const express = require('express');
const { pool } = require('../config/database');

const router = express.Router();

// Get basic statistics for a dataset
router.get('/stats/:datasetId', async (req, res) => {
  const { datasetId } = req.params;
  
  try {
    // Check cache first
    const cacheResult = await pool.query(`
      SELECT cache_data FROM analytics_cache 
      WHERE dataset_id = $1 AND cache_key = 'basic_stats' 
      AND (expires_at IS NULL OR expires_at > NOW())
    `, [datasetId]);

    if (cacheResult.rows.length > 0) {
      return res.json({
        success: true,
        cached: true,
        stats: cacheResult.rows[0].cache_data
      });
    }

    // Get dataset info
    const datasetResult = await pool.query(
      'SELECT columns_info, row_count FROM datasets WHERE id = $1',
      [datasetId]
    );

    if (datasetResult.rows.length === 0) {
      return res.status(404).json({ error: 'Dataset not found' });
    }

    const columns = JSON.parse(datasetResult.rows[0].columns_info);
    const rowCount = datasetResult.rows[0].row_count;

    // Calculate statistics for each column
    const stats = {};
    
    for (const column of columns) {
      const columnStats = await pool.query(`
        SELECT 
          COUNT(*) as total_count,
          COUNT(CASE WHEN record_data->>$1 IS NOT NULL AND record_data->>$1 != '' THEN 1 END) as non_null_count,
          COUNT(DISTINCT record_data->>$1) as unique_count
        FROM data_records 
        WHERE dataset_id = $2
      `, [column, datasetId]);

      // Try to get numeric statistics
      const numericStats = await pool.query(`
        SELECT 
          MIN(CASE WHEN record_data->>$1 ~ '^-?[0-9]+\.?[0-9]*$' THEN CAST(record_data->>$1 AS NUMERIC) END) as min_val,
          MAX(CASE WHEN record_data->>$1 ~ '^-?[0-9]+\.?[0-9]*$' THEN CAST(record_data->>$1 AS NUMERIC) END) as max_val,
          AVG(CASE WHEN record_data->>$1 ~ '^-?[0-9]+\.?[0-9]*$' THEN CAST(record_data->>$1 AS NUMERIC) END) as avg_val
        FROM data_records 
        WHERE dataset_id = $2
      `, [column, datasetId]);

      const baseStats = columnStats.rows[0];
      const numStats = numericStats.rows[0];

      stats[column] = {
        totalCount: parseInt(baseStats.total_count),
        nonNullCount: parseInt(baseStats.non_null_count),
        uniqueCount: parseInt(baseStats.unique_count),
        nullCount: parseInt(baseStats.total_count) - parseInt(baseStats.non_null_count),
        isNumeric: numStats.min_val !== null,
        min: numStats.min_val,
        max: numStats.max_val,
        avg: numStats.avg_val
      };
    }

    // Cache the results for 1 hour
    await pool.query(`
      INSERT INTO analytics_cache (dataset_id, cache_key, cache_data, expires_at)
      VALUES ($1, 'basic_stats', $2, NOW() + INTERVAL '1 hour')
      ON CONFLICT (dataset_id, cache_key) 
      DO UPDATE SET cache_data = $2, expires_at = NOW() + INTERVAL '1 hour'
    `, [datasetId, JSON.stringify(stats)]);

    res.json({
      success: true,
      stats
    });

  } catch (error) {
    console.error('Error calculating statistics:', error);
    res.status(500).json({ error: 'Error calculating statistics' });
  }
});

// Get column distribution data
router.get('/distribution/:datasetId/:column', async (req, res) => {
  const { datasetId, column } = req.params;
  const { limit = 50 } = req.query;
  
  try {
    const cacheKey = `distribution_${column}_${limit}`;
    
    // Check cache
    const cacheResult = await pool.query(`
      SELECT cache_data FROM analytics_cache 
      WHERE dataset_id = $1 AND cache_key = $2 
      AND (expires_at IS NULL OR expires_at > NOW())
    `, [datasetId, cacheKey]);

    if (cacheResult.rows.length > 0) {
      return res.json({
        success: true,
        cached: true,
        distribution: cacheResult.rows[0].cache_data
      });
    }

    // Get distribution data
    const distributionResult = await pool.query(`
      SELECT 
        record_data->>$1 as value,
        COUNT(*) as count
      FROM data_records 
      WHERE dataset_id = $2 
        AND record_data->>$1 IS NOT NULL 
        AND record_data->>$1 != ''
      GROUP BY record_data->>$1
      ORDER BY count DESC
      LIMIT $3
    `, [column, datasetId, limit]);

    const distribution = distributionResult.rows.map(row => ({
      value: row.value,
      count: parseInt(row.count)
    }));

    // Cache for 30 minutes
    await pool.query(`
      INSERT INTO analytics_cache (dataset_id, cache_key, cache_data, expires_at)
      VALUES ($1, $2, $3, NOW() + INTERVAL '30 minutes')
      ON CONFLICT (dataset_id, cache_key) 
      DO UPDATE SET cache_data = $3, expires_at = NOW() + INTERVAL '30 minutes'
    `, [datasetId, cacheKey, JSON.stringify(distribution)]);

    res.json({
      success: true,
      distribution
    });

  } catch (error) {
    console.error('Error getting distribution:', error);
    res.status(500).json({ error: 'Error getting distribution' });
  }
});

// Get time series data (assuming a date/time column)
router.get('/timeseries/:datasetId', async (req, res) => {
  const { datasetId } = req.params;
  const { dateColumn, valueColumn, aggregation = 'sum' } = req.query;
  
  if (!dateColumn || !valueColumn) {
    return res.status(400).json({ error: 'dateColumn and valueColumn are required' });
  }

  try {
    const cacheKey = `timeseries_${dateColumn}_${valueColumn}_${aggregation}`;
    
    // Check cache
    const cacheResult = await pool.query(`
      SELECT cache_data FROM analytics_cache 
      WHERE dataset_id = $1 AND cache_key = $2 
      AND (expires_at IS NULL OR expires_at > NOW())
    `, [datasetId, cacheKey]);

    if (cacheResult.rows.length > 0) {
      return res.json({
        success: true,
        cached: true,
        timeseries: cacheResult.rows[0].cache_data
      });
    }

    let query;
    let queryParams = [datasetId, dateColumn, valueColumn];

    switch (aggregation) {
      case 'sum':
        query = `
          SELECT 
            DATE_TRUNC('day', record_data->>$2::timestamp) as date,
            SUM(CASE WHEN record_data->>$3 ~ '^-?[0-9]+\.?[0-9]*$' 
                THEN CAST(record_data->>$3 AS NUMERIC) ELSE 0 END) as value
          FROM data_records 
          WHERE dataset_id = $1 
            AND record_data->>$2 IS NOT NULL 
            AND record_data->>$2 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
          GROUP BY DATE_TRUNC('day', record_data->>$2::timestamp)
          ORDER BY date
        `;
        break;
      case 'avg':
        query = `
          SELECT 
            DATE_TRUNC('day', record_data->>$2::timestamp) as date,
            AVG(CASE WHEN record_data->>$3 ~ '^-?[0-9]+\.?[0-9]*$' 
                THEN CAST(record_data->>$3 AS NUMERIC) END) as value
          FROM data_records 
          WHERE dataset_id = $1 
            AND record_data->>$2 IS NOT NULL 
            AND record_data->>$2 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
          GROUP BY DATE_TRUNC('day', record_data->>$2::timestamp)
          ORDER BY date
        `;
        break;
      case 'count':
        query = `
          SELECT 
            DATE_TRUNC('day', record_data->>$2::timestamp) as date,
            COUNT(*) as value
          FROM data_records 
          WHERE dataset_id = $1 
            AND record_data->>$2 IS NOT NULL 
            AND record_data->>$2 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
          GROUP BY DATE_TRUNC('day', record_data->>$2::timestamp)
          ORDER BY date
        `;
        break;
      default:
        return res.status(400).json({ error: 'Invalid aggregation type' });
    }

    const result = await pool.query(query, queryParams);

    const timeseries = result.rows.map(row => ({
      date: row.date,
      value: parseFloat(row.value) || 0
    }));

    // Cache for 15 minutes
    await pool.query(`
      INSERT INTO analytics_cache (dataset_id, cache_key, cache_data, expires_at)
      VALUES ($1, $2, $3, NOW() + INTERVAL '15 minutes')
      ON CONFLICT (dataset_id, cache_key) 
      DO UPDATE SET cache_data = $3, expires_at = NOW() + INTERVAL '15 minutes'
    `, [datasetId, cacheKey, JSON.stringify(timeseries)]);

    res.json({
      success: true,
      timeseries
    });

  } catch (error) {
    console.error('Error getting time series data:', error);
    res.status(500).json({ error: 'Error getting time series data' });
  }
});

// Clear cache for a dataset
router.delete('/cache/:datasetId', async (req, res) => {
  const { datasetId } = req.params;
  
  try {
    await pool.query('DELETE FROM analytics_cache WHERE dataset_id = $1', [datasetId]);
    
    res.json({
      success: true,
      message: 'Cache cleared successfully'
    });
  } catch (error) {
    console.error('Error clearing cache:', error);
    res.status(500).json({ error: 'Error clearing cache' });
  }
});

module.exports = router;
