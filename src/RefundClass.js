const ScyllaDb = require('./utils/ScyllaDb');
const SafeUtils = require('./utils/SafeUtils');
const Logger = require('./utils/Logger');
const ErrorHandler = require('./utils/ErrorHandler');
const { TABLE_NAME, GSI_NAMES, ALLOWED_UPDATE_FIELDS } = require('./config/tableConfig');

/**
 * RefundClass - Single place to store, read, edit, and monitor refund records in ScyllaDB
 * 
 * Features:
 * - CRUD operations with validation and logging
 * - Idempotency support via idempotencyKey
 * - Soft delete functionality
 * - Query by orderId, userId, status+createdAt, idempotencyKey
 * - GSI-based monitoring queries
 */
class RefundClass {
  constructor() {
    this.tableName = TABLE_NAME;
    this.gsiNames = GSI_NAMES;
  }

  /**
   * Creates a new refund record with idempotency support
   * 
   * @param {Object} refundData - The refund data to create
   * @param {string} refundData.refundId - Unique refund identifier
   * @param {string} refundData.orderId - Associated order ID
   * @param {string} refundData.userId - User who initiated the refund
   * @param {number} refundData.amount - Refund amount
   * @param {string} refundData.currency - Currency code
   * @param {string} refundData.status - Refund status (pending, approved, rejected, processed, failed)
   * @param {string} refundData.idempotencyKey - Key to prevent duplicate creation
   * @param {string} [refundData.reason] - Refund reason
   * @param {Object} [refundData.metadata] - Additional metadata
   * @returns {Promise<Object>} Created or existing refund record
   */
  async create(refundData) {
    try {
      // Step 1: Validate and sanitize input
      const record = this.sanitizeAndValidateCreateInput(refundData);

      // Step 2: Idempotency lookup
      if (record.idempotencyKey) {
        const existingRefund = await this.tryGetByIdempotencyKey(record.idempotencyKey);
        if (existingRefund) {
          await Logger.writeLog({
            action: 'create',
            result: 'idempotent_return',
            refundId: existingRefund.refundId,
            idempotencyKey: record.idempotencyKey,
            message: 'Returning existing refund due to idempotency'
          });
          return existingRefund;
        }
      }

      // Step 3: Safe insert with conditional put
      const createdRefund = await this.putWithCreateSafety(record);

      // Step 4: Log success
      await Logger.writeLog({
        action: 'create',
        result: 'success',
        refundId: record.refundId,
        orderId: record.orderId,
        userId: record.userId,
        amount: record.amount,
        idempotencyKey: record.idempotencyKey
      });

      return createdRefund;

    } catch (error) {
      // Step 5: Log error and throw
      await Logger.writeLog({
        action: 'create_error',
        result: 'failure',
        error: error.message,
        refundData: refundData
      });
      
      ErrorHandler.recordError({
        method: 'RefundClass.create',
        error: error,
        context: { refundData }
      });
      
      throw error;
    }
  }

  /**
   * Gets a refund by refundId
   * 
   * @param {string} refundId - The refund ID to fetch
   * @param {Object} options - Query options
   * @param {boolean} [options.allowSoftDeleted=false] - Whether to return soft-deleted records
   * @returns {Promise<Object>} The refund record
   * @throws {Error} If refund not found or is soft-deleted (when allowSoftDeleted is false)
   */
  async get(refundId, { allowSoftDeleted = false } = {}) {
    try {
      // Step 1: Validate refundId
      if (!refundId || typeof refundId !== 'string') {
        throw new Error('Invalid refundId: must be a non-empty string');
      }

      // Step 2: Read from DB
      const item = await ScyllaDb.getItem(this.tableName, { refundId });

      // Step 3: Check if item exists
      if (!item) {
        throw new Error(`Refund not found: ${refundId}`);
      }

      // Step 4: Check soft delete status
      if (item.isDeleted === true && !allowSoftDeleted) {
        throw new Error(`Refund not found (soft deleted): ${refundId}`);
      }

      // Step 5: Log success
      await Logger.writeLog({
        action: 'get',
        result: 'success',
        refundId: refundId,
        allowSoftDeleted: allowSoftDeleted
      });

      return item;

    } catch (error) {
      await Logger.writeLog({
        action: 'get_error',
        result: 'failure',
        error: error.message,
        refundId: refundId
      });
      
      ErrorHandler.recordError({
        method: 'RefundClass.get',
        error: error,
        context: { refundId, allowSoftDeleted }
      });
      
      throw error;
    }
  }

  /**
   * Updates an existing refund record
   * 
   * @param {string} refundId - The refund ID to update
   * @param {Object} updateData - Fields to update
   * @returns {Promise<Object>} Updated refund record
   * @throws {Error} If refund not found, is deleted, or no valid fields provided
   */
  async update(refundId, updateData) {
    try {
      // Step 1: Validate refundId
      if (!refundId || typeof refundId !== 'string') {
        throw new Error('Invalid refundId: must be a non-empty string');
      }

      // Step 2: Ensure record exists
      const existingRecord = await this.get(refundId, { allowSoftDeleted: true });

      // Step 3: Block update if isDeleted
      if (existingRecord.isDeleted === true) {
        throw new Error(`Cannot update soft-deleted refund: ${refundId}`);
      }

      // Step 4: Sanitize allowed update fields
      const sanitizedUpdates = this.sanitizeAndValidateUpdateInput(updateData);

      if (Object.keys(sanitizedUpdates).length === 0) {
        throw new Error('No valid update fields provided');
      }

      // Step 5: Add updatedAt
      sanitizedUpdates.updatedAt = new Date().toISOString();

      // Step 6: Call ScyllaDb.updateItem
      const updatedRecord = await ScyllaDb.updateItem(
        this.tableName,
        { refundId },
        sanitizedUpdates
      );

      // Step 7: Log success
      await Logger.writeLog({
        action: 'update',
        result: 'success',
        refundId: refundId,
        updatedFields: Object.keys(sanitizedUpdates)
      });

      return updatedRecord;

    } catch (error) {
      await Logger.writeLog({
        action: 'update_error',
        result: 'failure',
        error: error.message,
        refundId: refundId,
        updateData: updateData
      });
      
      ErrorHandler.recordError({
        method: 'RefundClass.update',
        error: error,
        context: { refundId, updateData }
      });
      
      throw error;
    }
  }

  /**
   * Soft deletes a refund (marks as deleted without removing from DB)
   * 
   * @param {string} refundId - The refund ID to soft delete
   * @param {Object} options - Delete options
   * @param {string} [options.deletedBy='system'] - Who/what initiated the deletion
   * @returns {Promise<boolean>} True if deleted successfully
   */
  async softDelete(refundId, { deletedBy = 'system' } = {}) {
    try {
      // Step 1: Validate refundId
      if (!refundId || typeof refundId !== 'string') {
        throw new Error('Invalid refundId: must be a non-empty string');
      }

      // Step 2: Fetch record
      const existingRecord = await this.get(refundId, { allowSoftDeleted: true });

      // Step 3: If already deleted, return true
      if (existingRecord.isDeleted === true) {
        await Logger.writeLog({
          action: 'soft_delete',
          result: 'already_deleted',
          refundId: refundId
        });
        return true;
      }

      // Step 4: Build deletion fields
      const now = new Date().toISOString();
      const deletionFields = {
        isDeleted: true,
        deletedAt: now,
        deletedBy: deletedBy,
        updatedAt: now
      };

      // Step 5: Call ScyllaDb.updateItem
      await ScyllaDb.updateItem(this.tableName, { refundId }, deletionFields);

      // Step 6: Log success
      await Logger.writeLog({
        action: 'soft_delete',
        result: 'success',
        refundId: refundId,
        deletedBy: deletedBy
      });

      return true;

    } catch (error) {
      await Logger.writeLog({
        action: 'soft_delete_error',
        result: 'failure',
        error: error.message,
        refundId: refundId
      });
      
      ErrorHandler.recordError({
        method: 'RefundClass.softDelete',
        error: error,
        context: { refundId, deletedBy }
      });
      
      throw error;
    }
  }

  /**
   * Lists all refunds for a specific order
   * 
   * @param {string} orderId - The order ID to query
   * @param {Object} options - Query options
   * @param {number} [options.limit] - Maximum number of items to return
   * @param {string} [options.nextToken] - Pagination token
   * @returns {Promise<{items: Array, nextToken: string|null}>} Query results
   */
  async listByOrderId(orderId, { limit, nextToken } = {}) {
    try {
      if (!orderId || typeof orderId !== 'string') {
        throw new Error('Invalid orderId: must be a non-empty string');
      }

      const result = await ScyllaDb.query({
        tableName: this.tableName,
        indexName: this.gsiNames.orderId,
        hashKeyName: 'orderId',
        hashKeyValue: orderId,
        limit,
        nextToken
      });

      await Logger.writeLog({
        action: 'list_by_order_id',
        result: 'success',
        orderId: orderId,
        itemCount: result.items.length
      });

      return result;

    } catch (error) {
      await Logger.writeLog({
        action: 'list_by_order_id_error',
        result: 'failure',
        error: error.message,
        orderId: orderId
      });
      
      ErrorHandler.recordError({
        method: 'RefundClass.listByOrderId',
        error: error,
        context: { orderId, limit, nextToken }
      });
      
      throw error;
    }
  }

  /**
   * Lists all refunds for a specific user
   * 
   * @param {string} userId - The user ID to query
   * @param {Object} options - Query options
   * @param {number} [options.limit] - Maximum number of items to return
   * @param {string} [options.nextToken] - Pagination token
   * @returns {Promise<{items: Array, nextToken: string|null}>} Query results
   */
  async listByUserId(userId, { limit, nextToken } = {}) {
    try {
      if (!userId || typeof userId !== 'string') {
        throw new Error('Invalid userId: must be a non-empty string');
      }

      const result = await ScyllaDb.query({
        tableName: this.tableName,
        indexName: this.gsiNames.userId,
        hashKeyName: 'userId',
        hashKeyValue: userId,
        limit,
        nextToken
      });

      await Logger.writeLog({
        action: 'list_by_user_id',
        result: 'success',
        userId: userId,
        itemCount: result.items.length
      });

      return result;

    } catch (error) {
      await Logger.writeLog({
        action: 'list_by_user_id_error',
        result: 'failure',
        error: error.message,
        userId: userId
      });
      
      ErrorHandler.recordError({
        method: 'RefundClass.listByUserId',
        error: error,
        context: { userId, limit, nextToken }
      });
      
      throw error;
    }
  }

  /**
   * Lists refunds by status within a date range
   * 
   * @param {string} status - The status to query (pending, approved, rejected, processed, failed)
   * @param {Object} options - Query options
   * @param {string} [options.from] - Start timestamp (ISO format)
   * @param {string} [options.to] - End timestamp (ISO format)
   * @param {number} [options.limit] - Maximum number of items to return
   * @param {string} [options.nextToken] - Pagination token
   * @returns {Promise<{items: Array, nextToken: string|null}>} Query results
   */
  async listByStatusAndCreatedAtRange(status, { from, to, limit, nextToken } = {}) {
    try {
      if (!status || typeof status !== 'string') {
        throw new Error('Invalid status: must be a non-empty string');
      }

      const result = await ScyllaDb.queryByIndexWithOptionalRange({
        tableName: this.tableName,
        indexName: this.gsiNames.statusCreatedAt,
        hashKeyName: 'status',
        hashKeyValue: status,
        rangeKeyName: 'createdAt',
        rangeFrom: from,
        rangeTo: to,
        limit,
        nextToken
      });

      await Logger.writeLog({
        action: 'list_by_status_created_at',
        result: 'success',
        status: status,
        from: from,
        to: to,
        itemCount: result.items.length
      });

      return result;

    } catch (error) {
      await Logger.writeLog({
        action: 'list_by_status_created_at_error',
        result: 'failure',
        error: error.message,
        status: status
      });
      
      ErrorHandler.recordError({
        method: 'RefundClass.listByStatusAndCreatedAtRange',
        error: error,
        context: { status, from, to, limit, nextToken }
      });
      
      throw error;
    }
  }

  /**
   * Gets a refund by its idempotency key
   * 
   * @param {string} idempotencyKey - The idempotency key to search for
   * @returns {Promise<Object>} The refund record
   * @throws {Error} If no refund found with that key
   */
  async getByIdempotencyKey(idempotencyKey) {
    try {
      const refund = await this.tryGetByIdempotencyKey(idempotencyKey);
      
      if (!refund) {
        throw new Error(`No refund found with idempotencyKey: ${idempotencyKey}`);
      }

      await Logger.writeLog({
        action: 'get_by_idempotency_key',
        result: 'success',
        idempotencyKey: idempotencyKey,
        refundId: refund.refundId
      });

      return refund;

    } catch (error) {
      await Logger.writeLog({
        action: 'get_by_idempotency_key_error',
        result: 'failure',
        error: error.message,
        idempotencyKey: idempotencyKey
      });
      
      ErrorHandler.recordError({
        method: 'RefundClass.getByIdempotencyKey',
        error: error,
        context: { idempotencyKey }
      });
      
      throw error;
    }
  }

  // ==================== HELPER METHODS ====================

  /**
   * Tries to get a refund by idempotencyKey (returns null if not found)
   * 
   * @param {string} idempotencyKey - The idempotency key
   * @returns {Promise<Object|null>} Refund record or null
   */
  async tryGetByIdempotencyKey(idempotencyKey) {
    if (!idempotencyKey) {
      return null;
    }

    try {
      const result = await ScyllaDb.query({
        tableName: this.tableName,
        indexName: this.gsiNames.idempotencyKey,
        hashKeyName: 'idempotencyKey',
        hashKeyValue: idempotencyKey,
        limit: 1
      });

      return result.items && result.items.length > 0 ? result.items[0] : null;
    } catch (error) {
      // If GSI doesn't exist, return null (idempotency not supported)
      return null;
    }
  }

  /**
   * Safely inserts a record with conditional write or fallback get-then-put
   * 
   * @param {Object} record - The record to insert
   * @returns {Promise<Object>} The inserted record
   */
  async putWithCreateSafety(record) {
    try {
      // Try conditional put (attribute_not_exists)
      await ScyllaDb.putItem(this.tableName, record, {
        conditionExpression: 'attribute_not_exists(refundId)'
      });
      return record;
    } catch (error) {
      if (error.code === 'ConditionalCheckFailedException') {
        // Record already exists
        const existing = await ScyllaDb.getItem(this.tableName, { refundId: record.refundId });
        if (existing) {
          return existing;
        }
      }

      // If conditional write not supported, fallback to get-then-put
      if (error.message && error.message.includes('not supported')) {
        const existing = await ScyllaDb.getItem(this.tableName, { refundId: record.refundId });
        if (existing) {
          throw new Error(`Refund already exists with refundId: ${record.refundId}`);
        }
        await ScyllaDb.putItem(this.tableName, record);
        return record;
      }

      throw error;
    }
  }

  /**
   * Sanitizes and validates create input
   * 
   * @param {Object} refundData - Input data
   * @returns {Object} Validated and sanitized record
   */
  sanitizeAndValidateCreateInput(refundData) {
    const requiredFields = ['refundId', 'orderId', 'userId', 'amount', 'currency', 'status'];
    
    // Sanitize and validate
    const sanitized = SafeUtils.sanitizeValidate(refundData, {
      requiredFields,
      allowedFields: [
        ...requiredFields,
        'idempotencyKey',
        'reason',
        'metadata',
        'notes',
        'paymentMethod',
        'processedAt',
        'failedReason'
      ]
    });

    // Add timestamps and default values
    const now = new Date().toISOString();
    const record = {
      ...sanitized,
      createdAt: now,
      updatedAt: now,
      isDeleted: false
    };

    // Validate status
    const validStatuses = ['pending', 'approved', 'rejected', 'processed', 'failed'];
    if (!validStatuses.includes(record.status)) {
      throw new Error(`Invalid status: ${record.status}. Must be one of: ${validStatuses.join(', ')}`);
    }

    // Validate amount
    if (typeof record.amount !== 'number' || record.amount <= 0) {
      throw new Error('Invalid amount: must be a positive number');
    }

    return record;
  }

  /**
   * Sanitizes and validates update input (only allowed fields)
   * 
   * @param {Object} updateData - Fields to update
   * @returns {Object} Validated update object
   */
  sanitizeAndValidateUpdateInput(updateData) {
    if (!updateData || typeof updateData !== 'object') {
      throw new Error('Invalid updateData: must be an object');
    }

    const sanitized = {};

    // Only accept allowed update fields
    for (const field of ALLOWED_UPDATE_FIELDS) {
      if (updateData.hasOwnProperty(field)) {
        sanitized[field] = updateData[field];
      }
    }

    // Sanitize the allowed fields
    const validated = SafeUtils.sanitizeValidate(sanitized, {
      requiredFields: [],
      allowedFields: ALLOWED_UPDATE_FIELDS
    });

    // Validate status if present
    if (validated.status) {
      const validStatuses = ['pending', 'approved', 'rejected', 'processed', 'failed'];
      if (!validStatuses.includes(validated.status)) {
        throw new Error(`Invalid status: ${validated.status}. Must be one of: ${validStatuses.join(', ')}`);
      }
    }

    // Validate amount if present
    if (validated.amount !== undefined) {
      if (typeof validated.amount !== 'number' || validated.amount <= 0) {
        throw new Error('Invalid amount: must be a positive number');
      }
    }

    return validated;
  }
}

module.exports = RefundClass;
