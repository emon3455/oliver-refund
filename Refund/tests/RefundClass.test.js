/**
 * Unit Tests for RefundClass
 * 
 * Comprehensive test suite covering all methods and edge cases
 */

const RefundClass = require('../src/RefundClass');
const ScyllaDb = require('../src/utils/ScyllaDb');
const Logger = require('../src/utils/Logger');
const ErrorHandler = require('../src/utils/ErrorHandler');

// Mock dependencies
jest.mock('../src/utils/ScyllaDb');
jest.mock('../src/utils/Logger');
jest.mock('../src/utils/ErrorHandler');

describe('RefundClass', () => {
  let refundService;

  beforeEach(() => {
    refundService = new RefundClass();
    jest.clearAllMocks();
    
    // Default mock implementations
    Logger.writeLog = jest.fn().mockResolvedValue(undefined);
    ErrorHandler.recordError = jest.fn();
  });

  describe('create()', () => {
    test('should create a new refund successfully', async () => {
      const refundData = {
        refundId: 'refund_123',
        orderId: 'order_456',
        userId: 'user_789',
        amount: 99.99,
        currency: 'USD',
        status: 'pending',
        idempotencyKey: 'key_abc'
      };

      ScyllaDb.query = jest.fn().mockResolvedValue({ items: [] });
      ScyllaDb.putItem = jest.fn().mockResolvedValue(refundData);

      const result = await refundService.create(refundData);

      expect(result).toHaveProperty('refundId', 'refund_123');
      expect(result).toHaveProperty('createdAt');
      expect(result).toHaveProperty('isDeleted', false);
      expect(Logger.writeLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'create', result: 'success' })
      );
    });

    test('should return existing refund when idempotencyKey matches', async () => {
      const existingRefund = {
        refundId: 'refund_existing',
        orderId: 'order_456',
        userId: 'user_789',
        amount: 99.99,
        currency: 'USD',
        status: 'pending',
        idempotencyKey: 'key_abc'
      };

      ScyllaDb.query = jest.fn().mockResolvedValue({ items: [existingRefund] });

      const result = await refundService.create({
        refundId: 'refund_new',
        orderId: 'order_456',
        userId: 'user_789',
        amount: 99.99,
        currency: 'USD',
        status: 'pending',
        idempotencyKey: 'key_abc'
      });

      expect(result.refundId).toBe('refund_existing');
      expect(ScyllaDb.putItem).not.toHaveBeenCalled();
      expect(Logger.writeLog).toHaveBeenCalledWith(
        expect.objectContaining({ result: 'idempotent_return' })
      );
    });

    test('should throw error when required fields are missing', async () => {
      await expect(
        refundService.create({ refundId: 'test' })
      ).rejects.toThrow('Required field missing');
    });

    test('should throw error when status is invalid', async () => {
      await expect(
        refundService.create({
          refundId: 'refund_123',
          orderId: 'order_456',
          userId: 'user_789',
          amount: 99.99,
          currency: 'USD',
          status: 'invalid_status'
        })
      ).rejects.toThrow('Invalid status');
    });

    test('should throw error when amount is invalid', async () => {
      await expect(
        refundService.create({
          refundId: 'refund_123',
          orderId: 'order_456',
          userId: 'user_789',
          amount: -10,
          currency: 'USD',
          status: 'pending'
        })
      ).rejects.toThrow('Invalid amount');
    });
  });

  describe('get()', () => {
    test('should retrieve refund by ID successfully', async () => {
      const mockRefund = {
        refundId: 'refund_123',
        orderId: 'order_456',
        status: 'pending',
        isDeleted: false
      };

      ScyllaDb.getItem = jest.fn().mockResolvedValue(mockRefund);

      const result = await refundService.get('refund_123');

      expect(result).toEqual(mockRefund);
      expect(ScyllaDb.getItem).toHaveBeenCalledWith('Refunds', { refundId: 'refund_123' });
      expect(Logger.writeLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'get', result: 'success' })
      );
    });

    test('should throw error when refund not found', async () => {
      ScyllaDb.getItem = jest.fn().mockResolvedValue(null);

      await expect(
        refundService.get('non_existent')
      ).rejects.toThrow('Refund not found');
    });

    test('should throw error for soft-deleted refund by default', async () => {
      const mockRefund = {
        refundId: 'refund_123',
        isDeleted: true
      };

      ScyllaDb.getItem = jest.fn().mockResolvedValue(mockRefund);

      await expect(
        refundService.get('refund_123')
      ).rejects.toThrow('soft deleted');
    });

    test('should return soft-deleted refund when allowSoftDeleted is true', async () => {
      const mockRefund = {
        refundId: 'refund_123',
        isDeleted: true
      };

      ScyllaDb.getItem = jest.fn().mockResolvedValue(mockRefund);

      const result = await refundService.get('refund_123', { allowSoftDeleted: true });

      expect(result).toEqual(mockRefund);
    });
  });

  describe('update()', () => {
    test('should update refund successfully', async () => {
      const existingRefund = {
        refundId: 'refund_123',
        status: 'pending',
        isDeleted: false
      };

      const updatedRefund = {
        ...existingRefund,
        status: 'approved',
        notes: 'Approved by manager'
      };

      ScyllaDb.getItem = jest.fn().mockResolvedValue(existingRefund);
      ScyllaDb.updateItem = jest.fn().mockResolvedValue(updatedRefund);

      const result = await refundService.update('refund_123', {
        status: 'approved',
        notes: 'Approved by manager'
      });

      expect(result.status).toBe('approved');
      expect(ScyllaDb.updateItem).toHaveBeenCalledWith(
        'Refunds',
        { refundId: 'refund_123' },
        expect.objectContaining({ status: 'approved' })
      );
    });

    test('should throw error when updating soft-deleted refund', async () => {
      ScyllaDb.getItem = jest.fn().mockResolvedValue({
        refundId: 'refund_123',
        isDeleted: true
      });

      await expect(
        refundService.update('refund_123', { status: 'approved' })
      ).rejects.toThrow('Cannot update soft-deleted refund');
    });

    test('should throw error when no valid fields provided', async () => {
      ScyllaDb.getItem = jest.fn().mockResolvedValue({
        refundId: 'refund_123',
        isDeleted: false
      });

      await expect(
        refundService.update('refund_123', { invalidField: 'value' })
      ).rejects.toThrow('No valid update fields');
    });
  });

  describe('softDelete()', () => {
    test('should soft delete refund successfully', async () => {
      const existingRefund = {
        refundId: 'refund_123',
        isDeleted: false
      };

      ScyllaDb.getItem = jest.fn().mockResolvedValue(existingRefund);
      ScyllaDb.updateItem = jest.fn().mockResolvedValue({ ...existingRefund, isDeleted: true });

      const result = await refundService.softDelete('refund_123', { deletedBy: 'admin' });

      expect(result).toBe(true);
      expect(ScyllaDb.updateItem).toHaveBeenCalledWith(
        'Refunds',
        { refundId: 'refund_123' },
        expect.objectContaining({
          isDeleted: true,
          deletedBy: 'admin'
        })
      );
    });

    test('should return true if already deleted', async () => {
      ScyllaDb.getItem = jest.fn().mockResolvedValue({
        refundId: 'refund_123',
        isDeleted: true
      });

      const result = await refundService.softDelete('refund_123');

      expect(result).toBe(true);
      expect(ScyllaDb.updateItem).not.toHaveBeenCalled();
    });
  });

  describe('listByOrderId()', () => {
    test('should list refunds by order ID', async () => {
      const mockRefunds = [
        { refundId: 'refund_1', orderId: 'order_123' },
        { refundId: 'refund_2', orderId: 'order_123' }
      ];

      ScyllaDb.query = jest.fn().mockResolvedValue({
        items: mockRefunds,
        nextToken: null
      });

      const result = await refundService.listByOrderId('order_123');

      expect(result.items).toHaveLength(2);
      expect(result.items[0].orderId).toBe('order_123');
      expect(ScyllaDb.query).toHaveBeenCalledWith(
        expect.objectContaining({
          hashKeyName: 'orderId',
          hashKeyValue: 'order_123'
        })
      );
    });
  });

  describe('listByUserId()', () => {
    test('should list refunds by user ID', async () => {
      const mockRefunds = [
        { refundId: 'refund_1', userId: 'user_456' },
        { refundId: 'refund_2', userId: 'user_456' }
      ];

      ScyllaDb.query = jest.fn().mockResolvedValue({
        items: mockRefunds,
        nextToken: null
      });

      const result = await refundService.listByUserId('user_456');

      expect(result.items).toHaveLength(2);
      expect(result.items[0].userId).toBe('user_456');
    });
  });

  describe('listByStatusAndCreatedAtRange()', () => {
    test('should list refunds by status and date range', async () => {
      const mockRefunds = [
        { refundId: 'refund_1', status: 'pending', createdAt: '2025-12-24T10:00:00Z' },
        { refundId: 'refund_2', status: 'pending', createdAt: '2025-12-24T11:00:00Z' }
      ];

      ScyllaDb.queryByIndexWithOptionalRange = jest.fn().mockResolvedValue({
        items: mockRefunds,
        nextToken: null
      });

      const result = await refundService.listByStatusAndCreatedAtRange('pending', {
        from: '2025-12-24T00:00:00Z',
        to: '2025-12-24T23:59:59Z'
      });

      expect(result.items).toHaveLength(2);
      expect(result.items[0].status).toBe('pending');
    });
  });

  describe('getByIdempotencyKey()', () => {
    test('should get refund by idempotency key', async () => {
      const mockRefund = {
        refundId: 'refund_123',
        idempotencyKey: 'key_abc'
      };

      ScyllaDb.query = jest.fn().mockResolvedValue({
        items: [mockRefund]
      });

      const result = await refundService.getByIdempotencyKey('key_abc');

      expect(result.refundId).toBe('refund_123');
    });

    test('should throw error if not found', async () => {
      ScyllaDb.query = jest.fn().mockResolvedValue({ items: [] });

      await expect(
        refundService.getByIdempotencyKey('non_existent_key')
      ).rejects.toThrow('No refund found');
    });
  });
});
