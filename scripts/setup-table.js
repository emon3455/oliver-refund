/**
 * Table Setup Script
 * 
 * Creates the Refunds table with all necessary GSIs in ScyllaDB
 */

const AWS = require('aws-sdk');
const { TABLE_CREATION_PARAMS, TABLE_NAME } = require('../src/config/tableConfig');

// Configure DynamoDB client for ScyllaDB Alternator
const dynamodb = new AWS.DynamoDB({
  region: process.env.AWS_REGION || 'us-east-1',
  endpoint: process.env.SCYLLA_ENDPOINT || 'http://localhost:8000',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'dummy',
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'dummy'
});

async function setupTable() {
  console.log('='.repeat(60));
  console.log('Setting up Refunds table in ScyllaDB');
  console.log('='.repeat(60));

  try {
    // Check if table already exists
    console.log(`\nChecking if table '${TABLE_NAME}' exists...`);
    
    try {
      await dynamodb.describeTable({ TableName: TABLE_NAME }).promise();
      console.log(`✓ Table '${TABLE_NAME}' already exists!`);
      console.log('\nTo recreate the table, delete it first:');
      console.log(`  aws dynamodb delete-table --table-name ${TABLE_NAME} --endpoint-url ${process.env.SCYLLA_ENDPOINT || 'http://localhost:8000'}`);
      return;
    } catch (error) {
      if (error.code !== 'ResourceNotFoundException') {
        throw error;
      }
      console.log(`Table '${TABLE_NAME}' does not exist. Creating...`);
    }

    // Create the table
    console.log('\nCreating table with configuration:');
    console.log(`  Primary Key: refundId (HASH)`);
    console.log(`  GSIs:`);
    console.log(`    - gsi_orderId`);
    console.log(`    - gsi_userId`);
    console.log(`    - gsi_status_createdAt`);
    console.log(`    - gsi_idempotencyKey`);

    const result = await dynamodb.createTable(TABLE_CREATION_PARAMS).promise();
    
    console.log(`\n✓ Table created successfully!`);
    console.log(`  Table ARN: ${result.TableDescription.TableArn}`);
    console.log(`  Status: ${result.TableDescription.TableStatus}`);

    // Wait for table to be active
    console.log('\nWaiting for table to become ACTIVE...');
    await dynamodb.waitFor('tableExists', { TableName: TABLE_NAME }).promise();
    console.log('✓ Table is now ACTIVE');

    // Display final status
    const description = await dynamodb.describeTable({ TableName: TABLE_NAME }).promise();
    console.log('\nTable Details:');
    console.log(`  Table Name: ${description.Table.TableName}`);
    console.log(`  Item Count: ${description.Table.ItemCount}`);
    console.log(`  Table Size: ${description.Table.TableSizeBytes} bytes`);
    console.log(`  Number of GSIs: ${description.Table.GlobalSecondaryIndexes?.length || 0}`);

    console.log('\n' + '='.repeat(60));
    console.log('Table setup complete! You can now use RefundClass.');
    console.log('='.repeat(60));

  } catch (error) {
    console.error('\n❌ Error setting up table:', error.message);
    console.error('\nDetails:', error);
    process.exit(1);
  }
}

// Run setup
if (require.main === module) {
  setupTable().catch(console.error);
}

module.exports = { setupTable };
