/**
 * Example Usage of RefundClass
 * 
 * This file demonstrates how to use all the methods in the RefundClass
 * for common refund management scenarios.
 */

const RefundClass = require('../src/RefundClass');
const { v4: uuidv4 } = require('uuid');

// Initialize the RefundClass
const refundService = new RefundClass();

/**
 * Example 1: Creating a new refund
 */
async function example1_createRefund() {
  console.log('\n=== Example 1: Create Refund ===\n');

  try {
    const refundData = {
      refundId: `refund_${uuidv4()}`,
      orderId: 'order_123456',
      userId: 'user_789',
      amount: 99.99,
      currency: 'USD',
      status: 'pending',
      reason: 'Customer requested refund',
      idempotencyKey: `idempotency_${Date.now()}`,
      metadata: {
        originalPaymentId: 'payment_abc123',
        channel: 'web'
      }
    };

    const refund = await refundService.create(refundData);
    console.log('Refund created successfully:', refund);
    return refund;
  } catch (error) {
    console.error('Failed to create refund:', error.message);
    throw error;
  }
}

/**
 * Example 2: Creating with idempotency (retry scenario)
 */
async function example2_idempotentCreate() {
  console.log('\n=== Example 2: Idempotent Create (Retry) ===\n');

  try {
    const idempotencyKey = `idempotency_${Date.now()}_test`;
    
    const refundData = {
      refundId: `refund_${uuidv4()}`,
      orderId: 'order_999',
      userId: 'user_999',
      amount: 50.00,
      currency: 'USD',
      status: 'pending',
      idempotencyKey: idempotencyKey
    };

    // First attempt
    console.log('First attempt to create refund...');
    const refund1 = await refundService.create(refundData);
    console.log('Created:', refund1.refundId);

    // Second attempt with same idempotency key (simulating retry)
    console.log('\nSecond attempt (retry with same idempotency key)...');
    refundData.refundId = `refund_${uuidv4()}`; // Different refundId
    const refund2 = await refundService.create(refundData);
    console.log('Returned:', refund2.refundId);
    console.log('Same refund returned:', refund1.refundId === refund2.refundId);
  } catch (error) {
    console.error('Failed:', error.message);
  }
}

/**
 * Example 3: Getting a refund by ID
 */
async function example3_getRefund(refundId) {
  console.log('\n=== Example 3: Get Refund ===\n');

  try {
    // Get normal refund
    const refund = await refundService.get(refundId);
    console.log('Retrieved refund:', {
      refundId: refund.refundId,
      status: refund.status,
      amount: refund.amount
    });
    return refund;
  } catch (error) {
    console.error('Failed to get refund:', error.message);
  }
}

/**
 * Example 4: Updating a refund
 */
async function example4_updateRefund(refundId) {
  console.log('\n=== Example 4: Update Refund ===\n');

  try {
    const updates = {
      status: 'approved',
      notes: 'Approved by manager',
      processedAt: new Date().toISOString()
    };

    const updatedRefund = await refundService.update(refundId, updates);
    console.log('Refund updated:', {
      refundId: updatedRefund.refundId,
      status: updatedRefund.status,
      notes: updatedRefund.notes
    });
    return updatedRefund;
  } catch (error) {
    console.error('Failed to update refund:', error.message);
  }
}

/**
 * Example 5: Soft deleting a refund
 */
async function example5_softDeleteRefund(refundId) {
  console.log('\n=== Example 5: Soft Delete Refund ===\n');

  try {
    await refundService.softDelete(refundId, { deletedBy: 'admin_user' });
    console.log('Refund soft deleted successfully');

    // Try to get it normally (should fail)
    try {
      await refundService.get(refundId);
    } catch (error) {
      console.log('Normal get fails (as expected):', error.message);
    }

    // Get with allowSoftDeleted
    const deletedRefund = await refundService.get(refundId, { allowSoftDeleted: true });
    console.log('Retrieved with allowSoftDeleted:', {
      refundId: deletedRefund.refundId,
      isDeleted: deletedRefund.isDeleted,
      deletedBy: deletedRefund.deletedBy
    });
  } catch (error) {
    console.error('Failed:', error.message);
  }
}

/**
 * Example 6: Querying refunds by order ID
 */
async function example6_listByOrderId(orderId) {
  console.log('\n=== Example 6: List Refunds by Order ID ===\n');

  try {
    const result = await refundService.listByOrderId(orderId, { limit: 10 });
    console.log(`Found ${result.items.length} refunds for order ${orderId}`);
    
    result.items.forEach((refund, index) => {
      console.log(`  ${index + 1}. Refund ${refund.refundId}: ${refund.status} - $${refund.amount}`);
    });

    if (result.nextToken) {
      console.log('More results available (pagination token exists)');
    }

    return result;
  } catch (error) {
    console.error('Failed to list by order:', error.message);
  }
}

/**
 * Example 7: Querying refunds by user ID
 */
async function example7_listByUserId(userId) {
  console.log('\n=== Example 7: List Refunds by User ID ===\n');

  try {
    const result = await refundService.listByUserId(userId, { limit: 10 });
    console.log(`Found ${result.items.length} refunds for user ${userId}`);
    
    result.items.forEach((refund, index) => {
      console.log(`  ${index + 1}. Order ${refund.orderId}: ${refund.status} - $${refund.amount}`);
    });

    return result;
  } catch (error) {
    console.error('Failed to list by user:', error.message);
  }
}

/**
 * Example 8: Querying refunds by status and date range
 */
async function example8_listByStatusAndDate() {
  console.log('\n=== Example 8: List Refunds by Status and Date Range ===\n');

  try {
    // Get pending refunds from the last 7 days
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const now = new Date();

    const result = await refundService.listByStatusAndCreatedAtRange('pending', {
      from: sevenDaysAgo.toISOString(),
      to: now.toISOString(),
      limit: 20
    });

    console.log(`Found ${result.items.length} pending refunds from last 7 days`);
    
    result.items.forEach((refund, index) => {
      console.log(`  ${index + 1}. ${refund.refundId}: $${refund.amount} (${refund.createdAt})`);
    });

    return result;
  } catch (error) {
    console.error('Failed to list by status and date:', error.message);
  }
}

/**
 * Example 9: Getting refund by idempotency key
 */
async function example9_getByIdempotencyKey(idempotencyKey) {
  console.log('\n=== Example 9: Get Refund by Idempotency Key ===\n');

  try {
    const refund = await refundService.getByIdempotencyKey(idempotencyKey);
    console.log('Found refund by idempotency key:', {
      refundId: refund.refundId,
      idempotencyKey: refund.idempotencyKey,
      status: refund.status
    });
    return refund;
  } catch (error) {
    console.error('Failed to get by idempotency key:', error.message);
  }
}

/**
 * Example 10: Complete refund workflow
 */
async function example10_completeWorkflow() {
  console.log('\n=== Example 10: Complete Refund Workflow ===\n');

  try {
    // Step 1: Create refund
    console.log('Step 1: Creating refund...');
    const refundData = {
      refundId: `refund_${uuidv4()}`,
      orderId: 'order_workflow_test',
      userId: 'user_workflow',
      amount: 149.99,
      currency: 'USD',
      status: 'pending',
      reason: 'Defective product',
      idempotencyKey: `workflow_${Date.now()}`
    };
    const newRefund = await refundService.create(refundData);
    console.log(`Created: ${newRefund.refundId}`);

    // Step 2: Review and approve
    console.log('\nStep 2: Approving refund...');
    await refundService.update(newRefund.refundId, {
      status: 'approved',
      notes: 'Approved after review'
    });
    console.log('Status updated to approved');

    // Step 3: Process refund
    console.log('\nStep 3: Processing refund...');
    await refundService.update(newRefund.refundId, {
      status: 'processed',
      processedAt: new Date().toISOString(),
      notes: 'Payment sent to customer'
    });
    console.log('Refund processed successfully');

    // Step 4: View final state
    console.log('\nStep 4: Final refund state...');
    const finalRefund = await refundService.get(newRefund.refundId);
    console.log('Final state:', {
      refundId: finalRefund.refundId,
      status: finalRefund.status,
      amount: finalRefund.amount,
      processedAt: finalRefund.processedAt
    });

    return finalRefund;
  } catch (error) {
    console.error('Workflow failed:', error.message);
  }
}

/**
 * Example 11: Error handling scenarios
 */
async function example11_errorHandling() {
  console.log('\n=== Example 11: Error Handling ===\n');

  // Missing required fields
  try {
    console.log('Test 1: Missing required fields...');
    await refundService.create({
      refundId: 'test',
      // Missing orderId, userId, amount, currency, status
    });
  } catch (error) {
    console.log('✓ Caught validation error:', error.message);
  }

  // Invalid refund ID
  try {
    console.log('\nTest 2: Invalid refund ID...');
    await refundService.get('non_existent_refund_id');
  } catch (error) {
    console.log('✓ Caught not found error:', error.message);
  }

  // Update non-existent refund
  try {
    console.log('\nTest 3: Update non-existent refund...');
    await refundService.update('non_existent_id', { status: 'approved' });
  } catch (error) {
    console.log('✓ Caught update error:', error.message);
  }

  // Update with no valid fields
  try {
    console.log('\nTest 4: Update with no valid fields...');
    const testRefund = await refundService.create({
      refundId: `refund_${uuidv4()}`,
      orderId: 'order_test',
      userId: 'user_test',
      amount: 10,
      currency: 'USD',
      status: 'pending'
    });
    
    await refundService.update(testRefund.refundId, {
      invalidField: 'should be ignored'
    });
  } catch (error) {
    console.log('✓ Caught no valid fields error:', error.message);
  }
}

/**
 * Run all examples
 */
async function runAllExamples() {
  console.log('='.repeat(60));
  console.log('RefundClass Usage Examples');
  console.log('='.repeat(60));

  try {
    // Basic CRUD operations
    const refund = await example1_createRefund();
    await example3_getRefund(refund.refundId);
    await example4_updateRefund(refund.refundId);
    
    // Idempotency
    await example2_idempotentCreate();
    
    // Query operations
    await example6_listByOrderId('order_123456');
    await example7_listByUserId('user_789');
    await example8_listByStatusAndDate();
    
    // Complete workflow
    await example10_completeWorkflow();
    
    // Soft delete
    await example5_softDeleteRefund(refund.refundId);
    
    // Error handling
    await example11_errorHandling();

    console.log('\n' + '='.repeat(60));
    console.log('All examples completed!');
    console.log('='.repeat(60));
  } catch (error) {
    console.error('\nExample execution failed:', error);
  }
}

// Export examples for individual testing
module.exports = {
  example1_createRefund,
  example2_idempotentCreate,
  example3_getRefund,
  example4_updateRefund,
  example5_softDeleteRefund,
  example6_listByOrderId,
  example7_listByUserId,
  example8_listByStatusAndDate,
  example9_getByIdempotencyKey,
  example10_completeWorkflow,
  example11_errorHandling,
  runAllExamples
};

// Run all examples if this file is executed directly
if (require.main === module) {
  runAllExamples().catch(console.error);
}
