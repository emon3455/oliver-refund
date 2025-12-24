# RefundClass - ScyllaDB/DynamoDB Refund Management System

A production-ready refund management system designed for ScyllaDB (Alternator API) or DynamoDB, featuring idempotency, soft delete, comprehensive logging, and efficient monitoring queries.

---

## 📋 Table of Contents

- [What Problem Does This Solve?](#what-problem-does-this-solve)
- [How It Works](#how-it-works)
- [Architecture](#architecture)
- [Getting Started](#getting-started)
- [API Documentation](#api-documentation)
- [Usage Examples](#usage-examples)
- [Configuration](#configuration)
- [Testing](#testing)

---

## 🎯 What Problem Does This Solve?

### Problem 1: Duplicate Refunds from Retries
**Scenario**: Gateway timeouts, Lambda retries, queue redelivery, or user double-clicks can trigger multiple refund requests for the same transaction.

**Our Solution**: **Idempotency** - Uses `idempotencyKey` to detect and prevent duplicate refunds. If the same request comes twice, we return the existing refund instead of creating a new one.

```javascript
// First request creates refund
await refundService.create({ 
  refundId: 'refund_1',
  idempotencyKey: 'payment_timeout_123',
  ...
});

// Retry with same key returns existing refund (no duplicate!)
await refundService.create({ 
  refundId: 'refund_2',
  idempotencyKey: 'payment_timeout_123', // Same key
  ...
});
// Returns refund_1, not creating refund_2
```

### Problem 2: Lost Audit Trail from Hard Deletes
**Scenario**: Deleting refund records destroys historical data needed for audits, compliance, and investigations.

**Our Solution**: **Soft Delete** - Records are marked as deleted (`isDeleted: true`) but remain in the database with timestamps and who deleted them.

```javascript
// Mark as deleted
await refundService.softDelete('refund_123', { deletedBy: 'admin' });

// Normal queries don't see it
await refundService.get('refund_123'); // Throws "not found"

// But admins/audits can still access
await refundService.get('refund_123', { allowSoftDeleted: true }); // Works!
```

### Problem 3: Slow Monitoring Queries
**Scenario**: Need to quickly find "all refunds for order X" or "pending refunds from last 24 hours" without slow table scans.

**Our Solution**: **Global Secondary Indexes (GSIs)** - Four GSIs enable O(1) lookups:
- `gsi_orderId` - Find all refunds for an order
- `gsi_userId` - Find all refunds for a user
- `gsi_status_createdAt` - Find refunds by status in date range
- `gsi_idempotencyKey` - Find refund by idempotency key

### Problem 4: Untracked Operations
**Scenario**: When issues occur in production, there's no visibility into what operations happened.

**Our Solution**: **Comprehensive Logging** - Every operation (create, update, delete, query) is logged with full context, timestamps, and results.

### Problem 5: Unsafe Input Data
**Scenario**: Malicious or malformed input can cause security issues or data corruption.

**Our Solution**: **Input Validation & Sanitization** - All inputs are validated, sanitized, and type-checked before database operations.

---

## 🔧 How It Works

### Core Components

```
┌─────────────────────────────────────────────────────────────┐
│                      Your Application                        │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                      RefundClass.js                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │ create() │  │  get()   │  │ update() │  │softDelete│   │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘   │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │
│  │listByOrderId │  │listByUserId  │  │listByStatus  │     │
│  └──────────────┘  └──────────────┘  └──────────────┘     │
└──────────┬──────────┬──────────┬──────────┬───────────────┘
           │          │          │          │
           ▼          ▼          ▼          ▼
    ┌──────────┐ ┌─────────┐ ┌────────┐ ┌──────────┐
    │ScyllaDb  │ │SafeUtils│ │Logger  │ │ErrorHandler│
    └────┬─────┘ └─────────┘ └────────┘ └──────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────┐
│              DynamoDB Local / ScyllaDB                       │
│                     Table: Refunds                           │
│  Primary Key: refundId (HASH)                                │
│  GSIs: gsi_orderId, gsi_userId, gsi_status_createdAt,       │
│        gsi_idempotencyKey                                    │
└─────────────────────────────────────────────────────────────┘
```

### Operation Flow: Create with Idempotency

1. **Validate Input**: SafeUtils checks required fields, sanitizes strings, validates types
2. **Check Idempotency**: Query `gsi_idempotencyKey` to see if refund already exists
3. **Return Existing**: If found, return the existing refund (prevents duplicate)
4. **Create New**: If not found, create new refund with conditional write
5. **Log Success**: Logger records the operation with full context
6. **Return Result**: Return created/existing refund to caller

### Operation Flow: Soft Delete

1. **Fetch Record**: Get the refund (with `allowSoftDeleted: true`)
2. **Check Status**: If already deleted, return success (idempotent)
3. **Mark Deleted**: Update with `isDeleted: true`, `deletedAt`, `deletedBy`
4. **Log Success**: Record the soft delete operation
5. **Future Queries**: Normal `get()` calls will now throw "not found"

### Operation Flow: Query by Order

1. **Query GSI**: Use `gsi_orderId` with orderId as hash key
2. **Fast Lookup**: O(1) query returns all matching refunds
3. **Pagination**: Support limit and nextToken for large result sets
4. **Log Success**: Record query operation
5. **Return Results**: Return items and pagination token

---

## 🏗️ Architecture

### Database Schema

**Table**: `Refunds`

**Primary Key**: 
- `refundId` (HASH)

**Attributes**:
- `refundId` - Unique refund identifier
- `orderId` - Associated order
- `userId` - User who requested refund
- `amount` - Refund amount (number)
- `currency` - Currency code (USD, EUR, etc.)
- `status` - pending | approved | rejected | processed | failed
- `idempotencyKey` - Unique key for duplicate prevention
- `reason` - Refund reason
- `notes` - Additional notes
- `metadata` - Custom JSON data
- `createdAt` - Creation timestamp (ISO 8601)
- `updatedAt` - Last update timestamp
- `isDeleted` - Soft delete flag (boolean)
- `deletedAt` - Deletion timestamp
- `deletedBy` - Who deleted it
- `processedAt` - Processing timestamp
- `failedReason` - Failure reason if status=failed

**Global Secondary Indexes**:

1. **gsi_orderId**
   - Hash Key: `orderId`
   - Use Case: "Show all refunds for order #12345"

2. **gsi_userId**
   - Hash Key: `userId`
   - Use Case: "Show refund history for user"

3. **gsi_status_createdAt**
   - Hash Key: `status`
   - Range Key: `createdAt`
   - Use Case: "Show pending refunds from last 24 hours"

4. **gsi_idempotencyKey**
   - Hash Key: `idempotencyKey`
   - Use Case: "Check if refund already created for this request"

---

## 🚀 Getting Started

### Prerequisites

- Node.js 14+
- Docker (for DynamoDB Local)

### Installation

1. **Clone/Navigate to project**:
```bash
cd RefundClass
```

2. **Install dependencies**:
```bash
npm install
```

3. **Set up environment**:
```bash
cp .env.example .env
# Edit .env if needed (defaults work for local development)
```

4. **Start database**:
```bash
docker-compose up -d
# Starts DynamoDB Local on port 8000
```

5. **Create table**:
```bash
npm run setup-table
```

6. **Test it**:
```bash
npm run example
```

### Verify Setup

You should see:
```
✓ Table created successfully!
  Table Name: Refunds
  Number of GSIs: 4
```

Then examples will run showing all operations working.

---

## 📚 API Documentation

### Constructor

```javascript
const RefundClass = require('./src/RefundClass');
const refundService = new RefundClass();
```

### Methods

#### `create(refundData)`

Creates a new refund with idempotency support.

**Parameters**:
```javascript
{
  refundId: string,          // Required: Unique ID
  orderId: string,           // Required: Associated order
  userId: string,            // Required: User requesting refund
  amount: number,            // Required: Refund amount (> 0)
  currency: string,          // Required: Currency code
  status: string,            // Required: pending|approved|rejected|processed|failed
  idempotencyKey: string,    // Optional: Prevents duplicates
  reason: string,            // Optional: Refund reason
  metadata: object,          // Optional: Custom data
  notes: string             // Optional: Additional notes
}
```

**Returns**: Promise<Object> - Created or existing refund

**Example**:
```javascript
const refund = await refundService.create({
  refundId: 'refund_abc123',
  orderId: 'order_456',
  userId: 'user_789',
  amount: 99.99,
  currency: 'USD',
  status: 'pending',
  idempotencyKey: 'payment_retry_001',
  reason: 'Customer requested'
});
```

---

#### `get(refundId, options)`

Retrieves a refund by ID.

**Parameters**:
- `refundId`: string - Refund ID to fetch
- `options.allowSoftDeleted`: boolean (default: false) - Include deleted records

**Returns**: Promise<Object> - Refund record

**Throws**: Error if not found or soft-deleted (unless allowed)

**Example**:
```javascript
// Normal get (excludes deleted)
const refund = await refundService.get('refund_abc123');

// Get including deleted (for admin/audit)
const deleted = await refundService.get('refund_abc123', { 
  allowSoftDeleted: true 
});
```

---

#### `update(refundId, updateData)`

Updates specific fields on an existing refund.

**Allowed Fields**:
- `status`, `amount`, `currency`, `reason`, `notes`
- `metadata`, `paymentMethod`, `processedAt`, `failedReason`

**Parameters**:
- `refundId`: string - Refund to update
- `updateData`: object - Fields to update (only allowed fields)

**Returns**: Promise<Object> - Updated refund

**Throws**: Error if refund not found, is deleted, or no valid fields

**Example**:
```javascript
await refundService.update('refund_abc123', {
  status: 'approved',
  notes: 'Approved by manager',
  processedAt: new Date().toISOString()
});
```

---

#### `softDelete(refundId, options)`

Marks refund as deleted without removing from database.

**Parameters**:
- `refundId`: string - Refund to delete
- `options.deletedBy`: string (default: 'system') - Who initiated deletion

**Returns**: Promise<boolean> - true if successful

**Example**:
```javascript
await refundService.softDelete('refund_abc123', { 
  deletedBy: 'admin_john' 
});
```

---

#### `listByOrderId(orderId, options)`

Lists all refunds for a specific order.

**Parameters**:
- `orderId`: string - Order ID to query
- `options.limit`: number - Max items to return
- `options.nextToken`: string - Pagination token

**Returns**: Promise<{items: Array, nextToken: string|null}>

**Example**:
```javascript
const result = await refundService.listByOrderId('order_456', { 
  limit: 10 
});

console.log(`Found ${result.items.length} refunds`);
// Pagination
if (result.nextToken) {
  const nextPage = await refundService.listByOrderId('order_456', {
    nextToken: result.nextToken
  });
}
```

---

#### `listByUserId(userId, options)`

Lists all refunds for a specific user.

**Parameters**: Same as `listByOrderId`

**Example**:
```javascript
const userRefunds = await refundService.listByUserId('user_789');
```

---

#### `listByStatusAndCreatedAtRange(status, options)`

Lists refunds by status within a date range.

**Parameters**:
- `status`: string - Status to query
- `options.from`: string - Start timestamp (ISO 8601)
- `options.to`: string - End timestamp (ISO 8601)
- `options.limit`: number
- `options.nextToken`: string

**Example**:
```javascript
// Pending refunds from last 24 hours
const yesterday = new Date();
yesterday.setDate(yesterday.getDate() - 1);

const pending = await refundService.listByStatusAndCreatedAtRange('pending', {
  from: yesterday.toISOString(),
  to: new Date().toISOString()
});
```

---

#### `getByIdempotencyKey(idempotencyKey)`

Finds refund by idempotency key.

**Parameters**:
- `idempotencyKey`: string - Key to search

**Returns**: Promise<Object> - Refund record

**Throws**: Error if not found

**Example**:
```javascript
const refund = await refundService.getByIdempotencyKey('payment_retry_001');
```

---

## 💡 Usage Examples

### Basic CRUD Workflow

```javascript
const RefundClass = require('./src/RefundClass');
const refundService = new RefundClass();

async function refundWorkflow() {
  // 1. Create refund
  const refund = await refundService.create({
    refundId: 'refund_001',
    orderId: 'order_123',
    userId: 'user_456',
    amount: 149.99,
    currency: 'USD',
    status: 'pending',
    idempotencyKey: 'checkout_timeout_789',
    reason: 'Product defective'
  });

  // 2. Manager reviews and approves
  await refundService.update(refund.refundId, {
    status: 'approved',
    notes: 'Valid reason, approved'
  });

  // 3. Finance processes the refund
  await refundService.update(refund.refundId, {
    status: 'processed',
    processedAt: new Date().toISOString()
  });

  // 4. View final state
  const final = await refundService.get(refund.refundId);
  console.log('Refund completed:', final);
}
```

### Idempotency in Action

```javascript
// Simulate a retry scenario
async function handlePaymentTimeout() {
  const idempotencyKey = 'payment_123_timeout';
  
  try {
    // First attempt
    const refund1 = await refundService.create({
      refundId: 'refund_attempt1',
      orderId: 'order_123',
      userId: 'user_456',
      amount: 50.00,
      currency: 'USD',
      status: 'pending',
      idempotencyKey: idempotencyKey
    });
    console.log('Created:', refund1.refundId);
  } catch (error) {
    console.error('First attempt failed');
  }

  // Retry after timeout (different refundId, same idempotencyKey)
  const refund2 = await refundService.create({
    refundId: 'refund_attempt2',
    orderId: 'order_123',
    userId: 'user_456',
    amount: 50.00,
    currency: 'USD',
    status: 'pending',
    idempotencyKey: idempotencyKey // Same key!
  });
  
  console.log('Retry returned:', refund2.refundId);
  // refund2.refundId === refund1.refundId (no duplicate created!)
}
```

### Admin Dashboard Queries

```javascript
// Support dashboard showing refund overview
async function supportDashboard(orderId, userId) {
  // All refunds for this order
  const orderRefunds = await refundService.listByOrderId(orderId);
  const orderTotal = orderRefunds.items.reduce((sum, r) => sum + r.amount, 0);
  
  console.log(`Order ${orderId}:`);
  console.log(`  Total refunds: ${orderRefunds.items.length}`);
  console.log(`  Total amount: $${orderTotal}`);

  // Customer refund history
  const userRefunds = await refundService.listByUserId(userId);
  console.log(`Customer has ${userRefunds.items.length} refunds`);

  // Recent pending refunds needing attention
  const oneDayAgo = new Date();
  oneDayAgo.setDate(oneDayAgo.getDate() - 1);
  
  const pending = await refundService.listByStatusAndCreatedAtRange('pending', {
    from: oneDayAgo.toISOString(),
    to: new Date().toISOString()
  });
  
  console.log(`${pending.items.length} pending refunds need review`);
}
```

---

## ⚙️ Configuration

### Environment Variables

Create `.env` file:

```bash
# Database Connection
SCYLLA_ENDPOINT=http://localhost:8000
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=dummy
AWS_SECRET_ACCESS_KEY=dummy

# Logging
LOG_LEVEL=info                    # error, warn, info, debug
ENABLE_CONSOLE_LOGS=true
ENABLE_ERROR_TRACKING=true

# Environment
NODE_ENV=development              # development, production
```

### Refund Statuses

Valid status values:
- `pending` - Awaiting approval
- `approved` - Approved, awaiting processing
- `rejected` - Refund denied
- `processed` - Successfully processed
- `failed` - Processing failed

### Updateable Fields

Only these fields can be updated via `update()`:
- status, amount, currency
- reason, notes, metadata
- paymentMethod, processedAt, failedReason

All other fields are immutable after creation.

---

## 🧪 Testing

### Run All Examples

```bash
npm run example
```

This runs 11 comprehensive examples demonstrating:
- Create with idempotency
- Get, update, soft delete
- All query methods
- Error handling
- Complete workflow

### Run Unit Tests

```bash
npm test
```

### Manual Testing

```javascript
// Test individual features
const RefundClass = require('./src/RefundClass');
const refundService = new RefundClass();

// Create test refund
const refund = await refundService.create({
  refundId: 'test_001',
  orderId: 'test_order',
  userId: 'test_user',
  amount: 10.00,
  currency: 'USD',
  status: 'pending'
});

console.log('Created:', refund);
```

---

## 📊 Logging & Monitoring

Every operation is logged with:
- Action performed (create, get, update, etc.)
- Result (success, failure, idempotent_return)
- Timestamp (ISO 8601)
- Context (refundId, userId, orderId)
- Error details (if failed)

**Example log output**:
```
[2025-12-24T04:52:05.051Z] [INFO] [create] success {
  refundId: 'refund_abc123',
  orderId: 'order_456',
  userId: 'user_789',
  amount: 99.99,
  idempotencyKey: 'payment_retry_001',
  environment: 'development'
}
```

---

## 🔒 Security

### Input Validation
- All required fields enforced
- Type checking (amount must be number > 0)
- Enum validation (status must be valid value)
- String sanitization (XSS prevention)

### Access Control
- Soft-deleted records hidden from normal queries
- Only allowed fields can be updated
- Full audit trail maintained

### Error Handling
- All errors logged with context
- Sensitive data not exposed in error messages
- Errors recorded for monitoring

---

## 📁 Project Structure

```
RefundClass/
├── src/
│   ├── RefundClass.js              # Main class with 8 methods
│   ├── config/
│   │   └── tableConfig.js          # Table & GSI configuration
│   └── utils/
│       ├── ScyllaDb.js             # Database operations
│       ├── SafeUtils.js            # Input validation
│       ├── Logger.js               # Logging utility
│       └── ErrorHandler.js         # Error tracking
├── examples/
│   └── usage-examples.js           # 11 working examples
├── scripts/
│   └── setup-table.js              # Table creation script
├── tests/
│   └── RefundClass.test.js         # Unit tests
├── docker-compose.yml              # DynamoDB Local setup
├── package.json                    # Dependencies
└── README.md                       # This file
```

---

## 🚀 Production Deployment

### Checklist

- [ ] Update `.env` with production database endpoint
- [ ] Set production AWS credentials
- [ ] Enable external logging (CloudWatch, Datadog)
- [ ] Enable error tracking (Sentry, Rollbar)
- [ ] Set up monitoring dashboards
- [ ] Configure alerts for failed refunds
- [ ] Test with production-like data volume
- [ ] Review security settings

### Performance Tips

- Always use pagination for large queries (`limit` parameter)
- Set idempotency keys on all create operations
- Monitor GSI usage and query patterns
- Consider caching frequently accessed refunds
- Use appropriate table capacity settings

---

## 🤝 Support

- **Issues**: Check logs for detailed error information
- **Examples**: See `examples/usage-examples.js` for working code
- **Tests**: Run `npm test` to verify setup

---

## 📝 License

MIT
