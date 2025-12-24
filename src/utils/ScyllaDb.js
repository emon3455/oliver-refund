const AWS = require('aws-sdk');

/**
 * ScyllaDB wrapper using DynamoDB SDK (Alternator compatibility)
 * 
 * This wrapper provides a simplified interface for ScyllaDB operations
 * via the Alternator DynamoDB-compatible API.
 */
class ScyllaDb {
  constructor() {
    // Initialize DynamoDB client for ScyllaDB Alternator
    this.client = new AWS.DynamoDB.DocumentClient({
      region: process.env.AWS_REGION || 'us-east-1',
      endpoint: process.env.SCYLLA_ENDPOINT || 'http://localhost:8000',
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'dummy',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'dummy'
    });
  }

  /**
   * Get a single item by primary key
   * 
   * @param {string} tableName - Table name
   * @param {Object} key - Primary key (e.g., { refundId: 'xxx' })
   * @returns {Promise<Object|null>} Item or null if not found
   */
  async getItem(tableName, key) {
    try {
      const params = {
        TableName: tableName,
        Key: key
      };

      const result = await this.client.get(params).promise();
      return result.Item || null;
    } catch (error) {
      throw new Error(`ScyllaDb.getItem failed: ${error.message}`);
    }
  }

  /**
   * Put (insert/update) an item
   * 
   * @param {string} tableName - Table name
   * @param {Object} item - Item to put
   * @param {Object} options - Optional parameters
   * @param {string} [options.conditionExpression] - Condition for conditional write
   * @returns {Promise<Object>} The item that was put
   */
  async putItem(tableName, item, options = {}) {
    try {
      const params = {
        TableName: tableName,
        Item: item
      };

      if (options.conditionExpression) {
        params.ConditionExpression = options.conditionExpression;
      }

      await this.client.put(params).promise();
      return item;
    } catch (error) {
      if (error.code === 'ConditionalCheckFailedException') {
        throw error;
      }
      throw new Error(`ScyllaDb.putItem failed: ${error.message}`);
    }
  }

  /**
   * Update an existing item
   * 
   * @param {string} tableName - Table name
   * @param {Object} key - Primary key
   * @param {Object} updates - Fields to update
   * @returns {Promise<Object>} Updated item
   */
  async updateItem(tableName, key, updates) {
    try {
      const updateExpressions = [];
      const expressionAttributeNames = {};
      const expressionAttributeValues = {};

      let index = 0;
      for (const [field, value] of Object.entries(updates)) {
        const nameKey = `#field${index}`;
        const valueKey = `:value${index}`;
        
        updateExpressions.push(`${nameKey} = ${valueKey}`);
        expressionAttributeNames[nameKey] = field;
        expressionAttributeValues[valueKey] = value;
        
        index++;
      }

      const params = {
        TableName: tableName,
        Key: key,
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ReturnValues: 'ALL_NEW'
      };

      const result = await this.client.update(params).promise();
      return result.Attributes;
    } catch (error) {
      throw new Error(`ScyllaDb.updateItem failed: ${error.message}`);
    }
  }

  /**
   * Query items using GSI or main table
   * 
   * @param {Object} params - Query parameters
   * @param {string} params.tableName - Table name
   * @param {string} [params.indexName] - GSI name (optional)
   * @param {string} params.hashKeyName - Hash key attribute name
   * @param {*} params.hashKeyValue - Hash key value
   * @param {number} [params.limit] - Max items to return
   * @param {string} [params.nextToken] - Pagination token
   * @returns {Promise<{items: Array, nextToken: string|null}>}
   */
  async query({ tableName, indexName, hashKeyName, hashKeyValue, limit, nextToken }) {
    try {
      const params = {
        TableName: tableName,
        KeyConditionExpression: `#hkey = :hvalue`,
        ExpressionAttributeNames: {
          '#hkey': hashKeyName
        },
        ExpressionAttributeValues: {
          ':hvalue': hashKeyValue
        }
      };

      if (indexName) {
        params.IndexName = indexName;
      }

      if (limit) {
        params.Limit = limit;
      }

      if (nextToken) {
        params.ExclusiveStartKey = JSON.parse(Buffer.from(nextToken, 'base64').toString());
      }

      const result = await this.client.query(params).promise();

      return {
        items: result.Items || [],
        nextToken: result.LastEvaluatedKey 
          ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64')
          : null
      };
    } catch (error) {
      throw new Error(`ScyllaDb.query failed: ${error.message}`);
    }
  }

  /**
   * Query with optional range key conditions
   * 
   * @param {Object} params - Query parameters
   * @param {string} params.tableName - Table name
   * @param {string} params.indexName - GSI name
   * @param {string} params.hashKeyName - Hash key attribute name
   * @param {*} params.hashKeyValue - Hash key value
   * @param {string} params.rangeKeyName - Range key attribute name
   * @param {string} [params.rangeFrom] - Range start (inclusive)
   * @param {string} [params.rangeTo] - Range end (inclusive)
   * @param {number} [params.limit] - Max items to return
   * @param {string} [params.nextToken] - Pagination token
   * @returns {Promise<{items: Array, nextToken: string|null}>}
   */
  async queryByIndexWithOptionalRange({
    tableName,
    indexName,
    hashKeyName,
    hashKeyValue,
    rangeKeyName,
    rangeFrom,
    rangeTo,
    limit,
    nextToken
  }) {
    try {
      let keyConditionExpression = `#hkey = :hvalue`;
      const expressionAttributeNames = {
        '#hkey': hashKeyName
      };
      const expressionAttributeValues = {
        ':hvalue': hashKeyValue
      };

      // Add range key conditions if provided
      if (rangeFrom && rangeTo) {
        keyConditionExpression += ` AND #rkey BETWEEN :rfrom AND :rto`;
        expressionAttributeNames['#rkey'] = rangeKeyName;
        expressionAttributeValues[':rfrom'] = rangeFrom;
        expressionAttributeValues[':rto'] = rangeTo;
      } else if (rangeFrom) {
        keyConditionExpression += ` AND #rkey >= :rfrom`;
        expressionAttributeNames['#rkey'] = rangeKeyName;
        expressionAttributeValues[':rfrom'] = rangeFrom;
      } else if (rangeTo) {
        keyConditionExpression += ` AND #rkey <= :rto`;
        expressionAttributeNames['#rkey'] = rangeKeyName;
        expressionAttributeValues[':rto'] = rangeTo;
      }

      const params = {
        TableName: tableName,
        IndexName: indexName,
        KeyConditionExpression: keyConditionExpression,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues
      };

      if (limit) {
        params.Limit = limit;
      }

      if (nextToken) {
        params.ExclusiveStartKey = JSON.parse(Buffer.from(nextToken, 'base64').toString());
      }

      const result = await this.client.query(params).promise();

      return {
        items: result.Items || [],
        nextToken: result.LastEvaluatedKey
          ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64')
          : null
      };
    } catch (error) {
      throw new Error(`ScyllaDb.queryByIndexWithOptionalRange failed: ${error.message}`);
    }
  }

  /**
   * Delete an item (hard delete - not recommended for refunds)
   * 
   * @param {string} tableName - Table name
   * @param {Object} key - Primary key
   * @returns {Promise<void>}
   */
  async deleteItem(tableName, key) {
    try {
      const params = {
        TableName: tableName,
        Key: key
      };

      await this.client.delete(params).promise();
    } catch (error) {
      throw new Error(`ScyllaDb.deleteItem failed: ${error.message}`);
    }
  }
}

// Export singleton instance
module.exports = new ScyllaDb();
