/**
 * ErrorHandler - Centralized error recording and management
 * 
 * Records all errors for monitoring, alerting, and debugging.
 * Integrates with error tracking services in production.
 */
class ErrorHandler {
  constructor() {
    this.errors = [];
    this.maxStoredErrors = 100;
    this.enableErrorTracking = process.env.ENABLE_ERROR_TRACKING !== 'false';
  }

  /**
   * Records an error with context
   * 
   * @param {Object} errorData - Error information
   * @param {string} errorData.method - Method where error occurred
   * @param {Error} errorData.error - The error object
   * @param {Object} [errorData.context] - Additional context
   */
  recordError(errorData) {
    const { method, error, context = {} } = errorData;

    const errorRecord = {
      timestamp: new Date().toISOString(),
      method,
      errorMessage: error.message,
      errorName: error.name,
      errorCode: error.code,
      stack: error.stack,
      context,
      environment: process.env.NODE_ENV || 'development'
    };

    // Store in memory (for development/debugging)
    this.errors.push(errorRecord);
    
    // Keep only recent errors
    if (this.errors.length > this.maxStoredErrors) {
      this.errors.shift();
    }

    // Log to console in development
    if (process.env.NODE_ENV === 'development') {
      console.error(`[ErrorHandler] ${method}:`, {
        message: error.message,
        context
      });
    }

    // Send to external error tracking service
    if (this.enableErrorTracking) {
      this._sendToErrorTracker(errorRecord);
    }
  }

  /**
   * Sends error to external tracking service (Sentry, Rollbar, etc.)
   * 
   * @param {Object} errorRecord - Error record
   */
  _sendToErrorTracker(errorRecord) {
    // Example integration with Sentry:
    // const Sentry = require('@sentry/node');
    // Sentry.captureException(new Error(errorRecord.errorMessage), {
    //   tags: {
    //     method: errorRecord.method
    //   },
    //   extra: errorRecord.context
    // });

    // For now, just log that we would send to error tracker
    if (process.env.NODE_ENV === 'development') {
      console.log('[ErrorHandler] Would send to error tracker:', {
        method: errorRecord.method,
        message: errorRecord.errorMessage
      });
    }
  }

  /**
   * Gets recent errors (for debugging/monitoring)
   * 
   * @param {number} limit - Number of errors to return
   * @returns {Array<Object>} Recent errors
   */
  getRecentErrors(limit = 10) {
    return this.errors.slice(-limit);
  }

  /**
   * Gets errors for a specific method
   * 
   * @param {string} methodName - Method to filter by
   * @returns {Array<Object>} Errors for that method
   */
  getErrorsByMethod(methodName) {
    return this.errors.filter(err => err.method === methodName);
  }

  /**
   * Gets error count by method
   * 
   * @returns {Object} Error counts by method
   */
  getErrorStats() {
    const stats = {};
    
    for (const error of this.errors) {
      if (!stats[error.method]) {
        stats[error.method] = {
          count: 0,
          lastError: null
        };
      }
      stats[error.method].count++;
      stats[error.method].lastError = error.timestamp;
    }

    return stats;
  }

  /**
   * Clears stored errors (use with caution)
   */
  clearErrors() {
    this.errors = [];
  }

  /**
   * Creates a standardized error response
   * 
   * @param {string} code - Error code
   * @param {string} message - Error message
   * @param {Object} details - Additional details
   * @returns {Error} Formatted error
   */
  static createError(code, message, details = {}) {
    const error = new Error(message);
    error.code = code;
    error.details = details;
    return error;
  }

  /**
   * Common error types
   */
  static get ErrorTypes() {
    return {
      VALIDATION_ERROR: 'VALIDATION_ERROR',
      NOT_FOUND: 'NOT_FOUND',
      ALREADY_EXISTS: 'ALREADY_EXISTS',
      SOFT_DELETED: 'SOFT_DELETED',
      DATABASE_ERROR: 'DATABASE_ERROR',
      PERMISSION_DENIED: 'PERMISSION_DENIED',
      IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT'
    };
  }
}

// Export singleton instance
module.exports = new ErrorHandler();
