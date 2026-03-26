const express = require('express');
const { pool } = require('../config/database');

const router = express.Router();

// Get dashboard overview with all datasets
router.get('/overview', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        id,
        name,
        filename,
        file_size,
        columns_info,
        row_count,
        created_at,
        updated_at
      FROM datasets
      ORDER BY created_at DESC
    `);

    const overview = {
      totalDatasets: result.rows.length,
      totalRows: result.rows.reduce((sum, dataset) => sum + (dataset.row_count || 0), 0),
      totalSize: result.rows.reduce((sum, dataset) => sum + (dataset.file_size || 0), 0),
      datasets: result.rows.map(dataset => ({
        ...dataset,
        columns_info: JSON.parse(dataset.columns_info || '[]'),
        columnCount: JSON.parse(dataset.columns_info || '[]').length
      }))
    };

    res.json({
      success: true,
      overview
    });

  } catch (error) {
    console.error('Error getting dashboard overview:', error);
    res.status(500).json({ error: 'Error getting dashboard overview' });
  }
});

// Get dataset summary for dashboard cards
router.get('/dataset-summary/:datasetId', async (req, res) => {
  const { datasetId } = req.params;
  
  try {
    const datasetResult = await pool.query(`
      SELECT 
        id,
        name,
        filename,
        file_size,
        columns_info,
        row_count,
        created_at,
        updated_at
      FROM datasets
      WHERE id = $1
    `, [datasetId]);

    if (datasetResult.rows.length === 0) {
      return res.status(404).json({ error: 'Dataset not found' });
    }

    const dataset = datasetResult.rows[0];
    const columns = JSON.parse(dataset.columns_info || '[]');

    // Get sample data
    const sampleResult = await pool.query(`
      SELECT record_data
      FROM data_records
      WHERE dataset_id = $1
      LIMIT 5
    `, [datasetId]);

    const summary = {
      ...dataset,
      columns_info: columns,
      columnCount: columns.length,
      sampleData: sampleResult.rows.map(row => row.record_data)
    };

    res.json({
      success: true,
      summary
    });

  } catch (error) {
    console.error('Error getting dataset summary:', error);
    res.status(500).json({ error: 'Error getting dataset summary' });
  }
});

// Get chart data for different visualization types
router.get('/chart-data/:datasetId', async (req, res) => {
  const { datasetId } = req.params;
  const { type, column, limit = 10 } = req.query;
  
  try {
    let query;
    let data;

    switch (type) {
      case 'bar':
      case 'pie':
        if (!column) {
          return res.status(400).json({ error: 'Column is required for bar/pie charts' });
        }
        
        query = `
          SELECT 
            record_data->>$1 as label,
            COUNT(*) as value
          FROM data_records 
          WHERE dataset_id = $2 
            AND record_data->>$1 IS NOT NULL 
            AND record_data->>$1 != ''
          GROUP BY record_data->>$1
          ORDER BY value DESC
          LIMIT $3
        `;
        
        const result = await pool.query(query, [column, datasetId, limit]);
        data = {
          labels: result.rows.map(row => row.label),
          values: result.rows.map(row => parseInt(row.value))
        };
        break;

      case 'line':
        if (!column) {
          return res.status(400).json({ error: 'Column is required for line charts' });
        }
        
        // Try to detect if it's a date column or numeric column
        const dateTest = await pool.query(`
          SELECT COUNT(*) as count
          FROM data_records 
          WHERE dataset_id = $1 
            AND record_data->>$2 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
          LIMIT 100
        `, [datasetId, column]);

        if (parseInt(dateTest.rows[0].count) > 0) {
          // Treat as date column
          query = `
            SELECT 
              DATE_TRUNC('day', record_data->>$2::timestamp) as label,
              COUNT(*) as value
            FROM data_records 
            WHERE dataset_id = $1 
              AND record_data->>$2 IS NOT NULL 
              AND record_data->>$2 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
            GROUP BY DATE_TRUNC('day', record_data->>$2::timestamp)
            ORDER BY label
            LIMIT $3
          `;
        } else {
          // Treat as numeric column
          query = `
            SELECT 
              record_data->>$2 as label,
              COUNT(*) as value
            FROM data_records 
            WHERE dataset_id = $1 
              AND record_data->>$2 IS NOT NULL 
              AND record_data->>$2 != ''
            GROUP BY record_data->>$2
            ORDER BY value DESC
            LIMIT $3
          `;
        }
        
        const lineResult = await pool.query(query, [datasetId, column, limit]);
        data = {
          labels: lineResult.rows.map(row => row.label),
          values: lineResult.rows.map(row => parseInt(row.value))
        };
        break;

      case 'scatter':
        if (!column) {
          return res.status(400).json({ error: 'Column is required for scatter plots' });
        }
        
        query = `
          SELECT 
            record_data->>$1 as x,
            COUNT(*) as y
          FROM data_records 
          WHERE dataset_id = $2 
            AND record_data->>$1 IS NOT NULL 
            AND record_data->>$1 != ''
            AND record_data->>$1 ~ '^-?[0-9]+\.?[0-9]*$'
          GROUP BY record_data->>$1
          ORDER BY x
          LIMIT $3
        `;
        
        const scatterResult = await pool.query(query, [column, datasetId, limit]);
        data = {
          x: scatterResult.rows.map(row => parseFloat(row.x) || 0),
          y: scatterResult.rows.map(row => parseInt(row.value))
        };
        break;

      default:
        return res.status(400).json({ error: 'Invalid chart type' });
    }

    res.json({
      success: true,
      chartType: type,
      data
    });

  } catch (error) {
    console.error('Error getting chart data:', error);
    res.status(500).json({ error: 'Error getting chart data' });
  }
});

// Get top datasets by size
router.get('/top-datasets', async (req, res) => {
  const { limit = 5, sortBy = 'row_count' } = req.query;
  
  try {
    const validSortFields = ['row_count', 'file_size', 'created_at'];
    const sortField = validSortFields.includes(sortBy) ? sortBy : 'row_count';
    const sortOrder = sortBy === 'created_at' ? 'DESC' : 'DESC';

    const result = await pool.query(`
      SELECT 
        id,
        name,
        filename,
        file_size,
        row_count,
        created_at,
        columns_info
      FROM datasets
      ORDER BY ${sortField} ${sortOrder}
      LIMIT $1
    `, [limit]);

    const datasets = result.rows.map(dataset => ({
      ...dataset,
      columns_info: JSON.parse(dataset.columns_info || '[]'),
      columnCount: JSON.parse(dataset.columns_info || '[]').length
    }));

    res.json({
      success: true,
      datasets
    });

  } catch (error) {
    console.error('Error getting top datasets:', error);
    res.status(500).json({ error: 'Error getting top datasets' });
  }
});

// Get recent activity
router.get('/recent-activity', async (req, res) => {
  const { limit = 10 } = req.query;
  
  try {
    const result = await pool.query(`
      SELECT 
        'dataset_created' as activity_type,
        name as activity_description,
        created_at as timestamp
      FROM datasets
      ORDER BY created_at DESC
      LIMIT $1
    `, [limit]);

    res.json({
      success: true,
      activities: result.rows
    });

  } catch (error) {
    console.error('Error getting recent activity:', error);
    res.status(500).json({ error: 'Error getting recent activity' });
  }
});

module.exports = router;
