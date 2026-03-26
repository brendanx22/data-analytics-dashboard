const express = require('express');
const multer = require('multer');
const csv = require('csv-parser');
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/database');

const router = express.Router();

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../../uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + '.csv');
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024 // 10MB default
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'text/csv' || file.originalname.endsWith('.csv')) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV files are allowed'), false);
    }
  }
});

// Upload and process CSV file
router.post('/csv', upload.single('csvFile'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');

    // Insert dataset record
    const datasetResult = await client.query(`
      INSERT INTO datasets (name, filename, file_path, file_size)
      VALUES ($1, $2, $3, $4)
      RETURNING id
    `, [
      req.body.datasetName || req.file.originalname,
      req.file.originalname,
      req.file.path,
      req.file.size
    ]);

    const datasetId = datasetResult.rows[0].id;
    const records = [];
    const columns = new Set();
    let rowCount = 0;

    // Process CSV file
    await new Promise((resolve, reject) => {
      fs.createReadStream(req.file.path)
        .pipe(csv())
        .on('data', (data) => {
          // Collect column names
          Object.keys(data).forEach(key => columns.add(key));
          
          // Store record data
          records.push({
            dataset_id: datasetId,
            record_data: data
          });
          rowCount++;

          // Batch insert every 1000 records to avoid memory issues
          if (records.length >= 1000) {
            const values = records.map((record, index) => 
              `($${index * 2 + 1}, $${index * 2 + 2})`
            ).join(', ');
            
            const flatRecords = records.flatMap(record => [record.dataset_id, JSON.stringify(record.record_data)]);
            
            client.query(`
              INSERT INTO data_records (dataset_id, record_data)
              VALUES ${values}
            `, flatRecords);
            
            records.length = 0; // Clear the array
          }
        })
        .on('end', async () => {
          // Insert remaining records
          if (records.length > 0) {
            const values = records.map((record, index) => 
              `($${index * 2 + 1}, $${index * 2 + 2})`
            ).join(', ');
            
            const flatRecords = records.flatMap(record => [record.dataset_id, JSON.stringify(record.record_data)]);
            
            await client.query(`
              INSERT INTO data_records (dataset_id, record_data)
              VALUES ${values}
            `, flatRecords);
          }
          resolve();
        })
        .on('error', reject);
    });

    // Update dataset with column info and row count
    await client.query(`
      UPDATE datasets 
      SET columns_info = $1, row_count = $2, updated_at = CURRENT_TIMESTAMP
      WHERE id = $3
    `, [
      JSON.stringify(Array.from(columns)),
      rowCount,
      datasetId
    ]);

    await client.query('COMMIT');

    res.json({
      success: true,
      datasetId,
      message: 'File uploaded and processed successfully',
      stats: {
        columns: columns.size,
        rows: rowCount,
        fileSize: req.file.size
      }
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error processing CSV file:', error);
    
    // Clean up uploaded file on error
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    
    res.status(500).json({ error: 'Error processing CSV file: ' + error.message });
  } finally {
    client.release();
  }
});

// Get list of uploaded datasets
router.get('/datasets', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, name, filename, file_size, columns_info, row_count, created_at, updated_at
      FROM datasets
      ORDER BY created_at DESC
    `);

    res.json({
      success: true,
      datasets: result.rows
    });
  } catch (error) {
    console.error('Error fetching datasets:', error);
    res.status(500).json({ error: 'Error fetching datasets' });
  }
});

// Delete a dataset
router.delete('/datasets/:id', async (req, res) => {
  const { id } = req.params;
  
  try {
    // Get file path before deleting
    const datasetResult = await pool.query(
      'SELECT file_path FROM datasets WHERE id = $1',
      [id]
    );

    if (datasetResult.rows.length === 0) {
      return res.status(404).json({ error: 'Dataset not found' });
    }

    const filePath = datasetResult.rows[0].file_path;

    // Delete dataset (cascade will delete related records)
    await pool.query('DELETE FROM datasets WHERE id = $1', [id]);

    // Delete file from filesystem
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    res.json({
      success: true,
      message: 'Dataset deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting dataset:', error);
    res.status(500).json({ error: 'Error deleting dataset' });
  }
});

module.exports = router;
