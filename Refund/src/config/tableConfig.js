/**
 * Table Configuration for Refunds
 * 
 * Defines the table structure, GSI names, and allowed fields
 * for the Refunds table in ScyllaDB.
 */

const TABLE_NAME = 'Refunds';

const GSI_NAMES = {
  orderId: 'gsi_orderId',
  userId: 'gsi_userId',
  statusCreatedAt: 'gsi_status_createdAt',
  idempotencyKey: 'gsi_idempotencyKey'
};

// Fields that are allowed to be updated via the update() method
const ALLOWED_UPDATE_FIELDS = [
  'status',
  'amount',
  'currency',
  'reason',
  'notes',
  'metadata',
  'paymentMethod',
  'processedAt',
  'failedReason'
];

// Valid refund statuses
const REFUND_STATUSES = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  PROCESSED: 'processed',
  FAILED: 'failed'
};

/**
 * Table Schema (for reference when creating the table)
 * 
 * Primary Key:
 *   - refundId (HASH)
 * 
 * Attributes:
 *   - refundId: string (Primary Key)
 *   - orderId: string (GSI Hash Key)
 *   - userId: string (GSI Hash Key)
 *   - status: string (GSI Hash Key)
 *   - createdAt: string (ISO timestamp, GSI Range Key)
 *   - updatedAt: string (ISO timestamp)
 *   - idempotencyKey: string (GSI Hash Key)
 *   - amount: number
 *   - currency: string
 *   - reason: string
 *   - notes: string
 *   - metadata: object
 *   - paymentMethod: string
 *   - processedAt: string (ISO timestamp)
 *   - failedReason: string
 *   - isDeleted: boolean
 *   - deletedAt: string (ISO timestamp)
 *   - deletedBy: string
 * 
 * GSIs:
 *   1. gsi_orderId
 *      - Hash Key: orderId
 *      - Projection: ALL
 * 
 *   2. gsi_userId
 *      - Hash Key: userId
 *      - Projection: ALL
 * 
 *   3. gsi_status_createdAt
 *      - Hash Key: status
 *      - Range Key: createdAt
 *      - Projection: ALL
 * 
 *   4. gsi_idempotencyKey
 *      - Hash Key: idempotencyKey
 *      - Projection: ALL
 */

/**
 * DynamoDB/ScyllaDB table creation script (AWS SDK format)
 * 
 * Run this to create the table with proper GSIs:
 */
const TABLE_CREATION_PARAMS = {
  TableName: TABLE_NAME,
  BillingMode: 'PAY_PER_REQUEST',
  KeySchema: [
    { AttributeName: 'refundId', KeyType: 'HASH' }
  ],
  AttributeDefinitions: [
    { AttributeName: 'refundId', AttributeType: 'S' },
    { AttributeName: 'orderId', AttributeType: 'S' },
    { AttributeName: 'userId', AttributeType: 'S' },
    { AttributeName: 'status', AttributeType: 'S' },
    { AttributeName: 'createdAt', AttributeType: 'S' },
    { AttributeName: 'idempotencyKey', AttributeType: 'S' }
  ],
  GlobalSecondaryIndexes: [
    {
      IndexName: GSI_NAMES.orderId,
      KeySchema: [
        { AttributeName: 'orderId', KeyType: 'HASH' }
      ],
      Projection: {
        ProjectionType: 'ALL'
      }
    },
    {
      IndexName: GSI_NAMES.userId,
      KeySchema: [
        { AttributeName: 'userId', KeyType: 'HASH' }
      ],
      Projection: {
        ProjectionType: 'ALL'
      }
    },
    {
      IndexName: GSI_NAMES.statusCreatedAt,
      KeySchema: [
        { AttributeName: 'status', KeyType: 'HASH' },
        { AttributeName: 'createdAt', KeyType: 'RANGE' }
      ],
      Projection: {
        ProjectionType: 'ALL'
      }
    },
    {
      IndexName: GSI_NAMES.idempotencyKey,
      KeySchema: [
        { AttributeName: 'idempotencyKey', KeyType: 'HASH' }
      ],
      Projection: {
        ProjectionType: 'ALL'
      }
    }
  ]
};

module.exports = {
  TABLE_NAME,
  GSI_NAMES,
  ALLOWED_UPDATE_FIELDS,
  REFUND_STATUSES,
  TABLE_CREATION_PARAMS
};
