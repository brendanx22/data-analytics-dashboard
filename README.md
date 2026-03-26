# Data Analytics Dashboard Engine

A comprehensive data analytics dashboard built with Node.js, PostgreSQL, and React that allows users to upload CSV files, process data, and create interactive visualizations.

## Features

- **CSV Upload & Processing**: Drag-and-drop CSV file upload with automatic data parsing and storage
- **Interactive Dashboard**: Real-time overview of datasets with statistics and metrics
- **Data Visualization**: Multiple chart types (Bar, Pie, Line, Scatter) powered by Chart.js
- **Analytics Engine**: Statistical analysis including distributions, time series, and correlations
- **Responsive Design**: Modern UI built with Material-UI components
- **Database Management**: PostgreSQL backend with optimized queries and caching

## Tech Stack

### Backend
- **Node.js** - Runtime environment
- **Express.js** - Web framework
- **PostgreSQL** - Database
- **Multer** - File upload handling
- **CSV Parser** - CSV processing
- **Helmet** - Security middleware
- **Rate Limiting** - API protection

### Frontend
- **React** - UI framework
- **Material-UI** - Component library
- **Chart.js** - Data visualization
- **React Router** - Navigation
- **Axios** - HTTP client
- **React Dropzone** - File upload

## Installation

### Prerequisites
- Node.js (v14 or higher)
- PostgreSQL (v12 or higher)
- npm or yarn

### Database Setup

1. Create a PostgreSQL database:
```sql
CREATE DATABASE analytics_dashboard;
```

2. Create a user (optional):
```sql
CREATE USER analytics_user WITH PASSWORD 'your_password';
GRANT ALL PRIVILEGES ON DATABASE analytics_dashboard TO analytics_user;
```

### Backend Setup

1. Navigate to the project directory:
```bash
cd "Data Analytics Dashboard Engine"
```

2. Install backend dependencies:
```bash
npm install
```

3. Create environment file:
```bash
cp .env.example .env
```

4. Edit `.env` with your database configuration:
```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=analytics_dashboard
DB_USER=postgres
DB_PASSWORD=your_password
PORT=3001
NODE_ENV=development
```

### Frontend Setup

1. Navigate to client directory:
```bash
cd client
```

2. Install frontend dependencies:
```bash
npm install
```

3. Create environment file:
```bash
cp .env.example .env
```

4. Edit `.env` with API URL:
```env
REACT_APP_API_URL=http://localhost:3001/api
```

## Usage

### Starting the Application

1. Start the backend server:
```bash
npm run server
```

2. In a new terminal, start the frontend:
```bash
npm run client
```

Or use the convenience script:
```bash
npm run install-all
npm start
```

### Application Flow

1. **Upload CSV Files**: Navigate to the Upload page to drag and drop CSV files
2. **View Dashboard**: The main dashboard shows an overview of all datasets
3. **Analyze Data**: Click "Analyze" on any dataset to view detailed analytics and visualizations

### API Endpoints

#### Upload
- `POST /api/upload/csv` - Upload and process CSV file
- `GET /api/upload/datasets` - List all datasets
- `DELETE /api/upload/datasets/:id` - Delete a dataset

#### Analytics
- `GET /api/analytics/stats/:datasetId` - Get dataset statistics
- `GET /api/analytics/distribution/:datasetId/:column` - Get column distribution
- `GET /api/analytics/timeseries/:datasetId` - Get time series data
- `DELETE /api/analytics/cache/:datasetId` - Clear dataset cache

#### Dashboard
- `GET /api/dashboard/overview` - Get dashboard overview
- `GET /api/dashboard/dataset-summary/:datasetId` - Get dataset summary
- `GET /api/dashboard/chart-data/:datasetId` - Get chart data
- `GET /api/dashboard/top-datasets` - Get top datasets
- `GET /api/dashboard/recent-activity` - Get recent activity

## Database Schema

### Tables

1. **datasets** - Stores dataset metadata
   - `id` - Primary key
   - `name` - Dataset name
   - `filename` - Original filename
   - `file_path` - File storage path
   - `file_size` - File size in bytes
   - `columns_info` - JSON array of column names
   - `row_count` - Number of rows
   - `created_at` - Creation timestamp
   - `updated_at` - Last update timestamp

2. **data_records** - Stores processed CSV data
   - `id` - Primary key
   - `dataset_id` - Foreign key to datasets
   - `record_data` - JSON object containing row data
   - `created_at` - Creation timestamp

3. **analytics_cache** - Caches computed analytics
   - `id` - Primary key
   - `dataset_id` - Foreign key to datasets
   - `cache_key` - Cache identifier
   - `cache_data` - JSON cached data
   - `created_at` - Creation timestamp
   - `expires_at` - Cache expiration time

## Features in Detail

### CSV Processing
- Automatic column detection
- Data type inference
- Batch processing for large files
- Error handling and validation
- File size limits (configurable)

### Analytics Engine
- Basic statistics (count, min, max, average)
- Distribution analysis
- Time series processing
- Caching for performance
- Support for numeric and categorical data

### Visualizations
- Bar charts for categorical data
- Pie charts for proportions
- Line charts for trends
- Scatter plots for correlations
- Responsive and interactive
- Customizable colors and labels

### Performance Optimizations
- Database indexing
- Query result caching
- Batch processing
- Lazy loading
- Pagination for large datasets

## Development

### Scripts
- `npm start` - Start production server
- `npm run dev` - Start development server with nodemon
- `npm run server` - Start backend only
- `npm run client` - Start frontend only
- `npm run build` - Build frontend for production
- `npm run install-all` - Install all dependencies

### Project Structure
```
Data Analytics Dashboard Engine/
├── server/
│   ├── config/
│   │   └── database.js      # Database configuration
│   ├── routes/
│   │   ├── analytics.js     # Analytics endpoints
│   │   ├── dashboard.js     # Dashboard endpoints
│   │   └── upload.js        # Upload endpoints
│   └── index.js             # Main server file
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   └── Navbar.js    # Navigation component
│   │   ├── pages/
│   │   │   ├── Analytics.js # Analytics page
│   │   │   ├── Dashboard.js # Dashboard page
│   │   │   └── Upload.js    # Upload page
│   │   ├── App.js           # Main app component
│   │   └── App.css          # App styles
├── uploads/                 # File upload directory
├── package.json             # Backend dependencies
├── .env.example            # Environment template
└── README.md               # This file
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Troubleshooting

### Common Issues

1. **Database Connection Error**
   - Verify PostgreSQL is running
   - Check database credentials in `.env`
   - Ensure database exists

2. **File Upload Issues**
   - Check file size limits
   - Verify CSV format
   - Check upload directory permissions

3. **Frontend API Errors**
   - Verify backend is running on correct port
   - Check API URL in frontend `.env`
   - Ensure CORS is configured

### Performance Tips

1. For large CSV files (>10MB), consider increasing the file size limit
2. Use database indexes for frequently queried columns
3. Clear cache periodically for fresh analytics
4. Monitor database connection pool usage

## Future Enhancements

- [ ] Real-time data streaming
- [ ] Advanced analytics (correlations, regression)
- [ ] Export functionality (PDF, Excel)
- [ ] User authentication and authorization
- [ ] Data transformation tools
- [ ] Scheduled data imports
- [ ] Alerting and notifications
- [ ] Multi-dataset comparisons
