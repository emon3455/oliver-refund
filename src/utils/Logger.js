/**
 * Logger - Centralized logging utility for all refund operations
 * 
 * Logs all operations to console and optionally to external services
 * (CloudWatch, file system, etc.) for production monitoring and debugging.
 */
class Logger {
  constructor() {
    this.logLevel = process.env.LOG_LEVEL || 'info';
    this.enableConsole = process.env.ENABLE_CONSOLE_LOGS !== 'false';
    this.logLevels = {
      error: 0,
      warn: 1,
      info: 2,
      debug: 3
    };
  }

  /**
   * Main method to write a log entry
   * 
   * @param {Object} logData - Log entry data
   * @param {string} logData.action - Action being performed
   * @param {string} logData.result - Result of the action (success, failure, etc.)
   * @param {string} [logData.refundId] - Related refund ID
   * @param {string} [logData.userId] - Related user ID
   * @param {string} [logData.orderId] - Related order ID
   * @param {string} [logData.error] - Error message if applicable
   * @param {*} [logData.message] - Additional message
   * @returns {Promise<void>}
   */
  async writeLog(logData) {
    const timestamp = new Date().toISOString();
    const level = this._determineLevel(logData);

    const logEntry = {
      timestamp,
      level,
      service: 'RefundClass',
      ...logData,
      environment: process.env.NODE_ENV || 'development'
    };

    // Console logging
    if (this.enableConsole && this._shouldLog(level)) {
      this._logToConsole(logEntry);
    }

    // Could add external logging here:
    // - CloudWatch Logs
    // - File system
    // - External monitoring service
    // await this._logToCloudWatch(logEntry);
    // await this._logToFile(logEntry);
  }

  /**
   * Determines the log level based on action and result
   * 
   * @param {Object} logData - Log data
   * @returns {string} Log level
   */
  _determineLevel(logData) {
    if (logData.error || logData.result === 'failure') {
      return 'error';
    }

    if (logData.action && logData.action.includes('error')) {
      return 'error';
    }

    if (logData.result === 'warning' || logData.action === 'retry') {
      return 'warn';
    }

    return 'info';
  }

  /**
   * Checks if a log should be written based on log level
   * 
   * @param {string} level - Log level
   * @returns {boolean}
   */
  _shouldLog(level) {
    const currentLevel = this.logLevels[this.logLevel] || 2;
    const messageLevel = this.logLevels[level] || 2;
    return messageLevel <= currentLevel;
  }

  /**
   * Logs to console with appropriate formatting
   * 
   * @param {Object} logEntry - Log entry
   */
  _logToConsole(logEntry) {
    const { timestamp, level, action, result, refundId, error, ...rest } = logEntry;

    const prefix = `[${timestamp}] [${level.toUpperCase()}] [${action}]`;
    const mainMessage = `${prefix} ${result || ''}`;

    switch (level) {
      case 'error':
        console.error(mainMessage, {
          refundId,
          error,
          ...rest
        });
        break;
      case 'warn':
        console.warn(mainMessage, {
          refundId,
          ...rest
        });
        break;
      case 'debug':
        console.debug(mainMessage, {
          refundId,
          ...rest
        });
        break;
      default:
        console.log(mainMessage, {
          refundId,
          ...rest
        });
    }
  }

  /**
   * Example method for logging to CloudWatch (placeholder)
   * 
   * @param {Object} logEntry - Log entry
   */
  async _logToCloudWatch(logEntry) {
    // Implementation would go here
    // const CloudWatchLogs = require('aws-sdk').CloudWatchLogs;
    // const cloudwatch = new CloudWatchLogs();
    // await cloudwatch.putLogEvents({ ... });
  }

  /**
   * Example method for logging to file system (placeholder)
   * 
   * @param {Object} logEntry - Log entry
   */
  async _logToFile(logEntry) {
    // Implementation would go here
    // const fs = require('fs').promises;
    // await fs.appendFile('./logs/refund.log', JSON.stringify(logEntry) + '\n');
  }

  /**
   * Helper method to log errors with stack traces
   * 
   * @param {Error} error - Error object
   * @param {Object} context - Additional context
   */
  async logError(error, context = {}) {
    await this.writeLog({
      action: 'error',
      result: 'failure',
      error: error.message,
      stack: error.stack,
      ...context
    });
  }

  /**
   * Helper method to log info messages
   * 
   * @param {string} message - Message to log
   * @param {Object} context - Additional context
   */
  async logInfo(message, context = {}) {
    await this.writeLog({
      action: 'info',
      result: 'success',
      message,
      ...context
    });
  }

  /**
   * Helper method to log warnings
   * 
   * @param {string} message - Warning message
   * @param {Object} context - Additional context
   */
  async logWarning(message, context = {}) {
    await this.writeLog({
      action: 'warning',
      result: 'warning',
      message,
      ...context
    });
  }
}

// Export singleton instance
module.exports = new Logger();
