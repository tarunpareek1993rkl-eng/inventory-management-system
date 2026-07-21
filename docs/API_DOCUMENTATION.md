# API Documentation

## Base URL
```
http://localhost:5000/api
```

## Authentication

All endpoints (except login/register) require a JWT token in the Authorization header:

```
Authorization: Bearer <jwt_token>
```

## Response Format

### Success Response (2xx)
```json
{
  "success": true,
  "data": {},
  "message": "Operation successful",
  "timestamp": "2024-07-21T10:30:00Z"
}
```

### Error Response (4xx/5xx)
```json
{
  "success": false,
  "error": "Error code",
  "message": "Error description",
  "details": {},
  "timestamp": "2024-07-21T10:30:00Z"
}
```

## API Endpoints

---

## Auth Endpoints

### 1. Register User
**POST** `/auth/register`

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "password123",
  "first_name": "John",
  "last_name": "Doe"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "role": "staff"
  },
  "message": "User registered successfully"
}
```

### 2. Login
**POST** `/auth/login`

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "token": "jwt_token",
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "first_name": "John",
      "last_name": "Doe",
      "role": "admin"
    }
  },
  "message": "Login successful"
}
```

### 3. Get Current User
**GET** `/auth/me`

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "role": "admin",
    "warehouses": []
  }
}
```

### 4. Logout
**POST** `/auth/logout`

**Response:**
```json
{
  "success": true,
  "message": "Logged out successfully"
}
```

### 5. Refresh Token
**POST** `/auth/refresh`

**Response:**
```json
{
  "success": true,
  "data": {
    "token": "new_jwt_token"
  }
}
```

---

## User Management Endpoints

### 1. Get All Users
**GET** `/users?page=1&limit=10&role=admin&search=john`

**Query Parameters:**
- `page` (optional): Page number, default: 1
- `limit` (optional): Records per page, default: 10
- `role` (optional): Filter by role (admin, staff, warehouse)
- `search` (optional): Search by email or name
- `is_active` (optional): Filter by active status

**Response:**
```json
{
  "success": true,
  "data": {
    "users": [
      {
        "id": "uuid",
        "email": "user@example.com",
        "first_name": "John",
        "last_name": "Doe",
        "role": "admin",
        "is_active": true,
        "warehouses": [],
        "created_at": "2024-07-21T10:30:00Z"
      }
    ],
    "pagination": {
      "total": 50,
      "page": 1,
      "limit": 10,
      "pages": 5
    }
  }
}
```

### 2. Get User by ID
**GET** `/users/{id}`

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "role": "admin",
    "is_active": true,
    "phone": "1234567890",
    "warehouses": [],
    "last_login": "2024-07-21T10:30:00Z",
    "created_at": "2024-07-20T10:30:00Z"
  }
}
```

### 3. Create User
**POST** `/users` (Admin only)

**Request Body:**
```json
{
  "email": "newuser@example.com",
  "password": "password123",
  "first_name": "Jane",
  "last_name": "Smith",
  "role": "staff",
  "phone": "1234567890",
  "warehouse_ids": ["warehouse-uuid-1"]
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "newuser@example.com",
    "first_name": "Jane",
    "last_name": "Smith",
    "role": "staff"
  },
  "message": "User created successfully"
}
```

### 4. Update User
**PUT** `/users/{id}` (Admin or self)

**Request Body:**
```json
{
  "first_name": "Jane",
  "last_name": "Smith",
  "phone": "9876543210",
  "role": "warehouse"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "first_name": "Jane",
    "last_name": "Smith",
    "role": "warehouse"
  },
  "message": "User updated successfully"
}
```

### 5. Delete User
**DELETE** `/users/{id}` (Admin only)

**Response:**
```json
{
  "success": true,
  "message": "User deleted successfully"
}
```

### 6. Change Password
**PUT** `/users/{id}/change-password`

**Request Body:**
```json
{
  "current_password": "oldpassword",
  "new_password": "newpassword"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Password changed successfully"
}
```

---

## Warehouse Endpoints

### 1. Get All Warehouses
**GET** `/warehouses?page=1&limit=10&search=main&is_active=true`

**Response:**
```json
{
  "success": true,
  "data": {
    "warehouses": [
      {
        "id": "uuid",
        "name": "Main Warehouse",
        "code": "WH-001",
        "location": "123 Main St",
        "city": "New York",
        "state": "NY",
        "country": "USA",
        "contact_person": "John Manager",
        "phone": "1234567890",
        "email": "manager@warehouse.com",
        "is_active": true,
        "created_at": "2024-07-21T10:30:00Z"
      }
    ],
    "pagination": { }
  }
}
```

### 2. Get Warehouse by ID
**GET** `/warehouses/{id}`

### 3. Create Warehouse
**POST** `/warehouses` (Admin only)

**Request Body:**
```json
{
  "name": "Main Warehouse",
  "code": "WH-001",
  "location": "123 Main St",
  "city": "New York",
  "state": "NY",
  "country": "USA",
  "contact_person": "John Manager",
  "phone": "1234567890",
  "email": "manager@warehouse.com"
}
```

### 4. Update Warehouse
**PUT** `/warehouses/{id}` (Admin only)

### 5. Delete Warehouse
**DELETE** `/warehouses/{id}` (Admin only)

---

## Warehouse Bins Endpoints

### 1. Get All Bins
**GET** `/warehouses/{warehouse_id}/bins?page=1&limit=20`

**Response:**
```json
{
  "success": true,
  "data": {
    "bins": [
      {
        "id": "uuid",
        "warehouse_id": "uuid",
        "bin_code": "A-1-1-1",
        "aisle": "A",
        "rack": "1",
        "shelf": "1",
        "position": "1",
        "location_type": "shelf",
        "capacity_units": 100,
        "current_units": 45,
        "is_active": true
      }
    ]
  }
}
```

### 2. Create Bin
**POST** `/warehouses/{warehouse_id}/bins` (Admin, Warehouse)

**Request Body:**
```json
{
  "bin_code": "A-1-1-1",
  "aisle": "A",
  "rack": "1",
  "shelf": "1",
  "position": "1",
  "location_type": "shelf",
  "capacity_units": 100
}
```

### 3. Update Bin
**PUT** `/warehouses/{warehouse_id}/bins/{bin_id}` (Admin, Warehouse)

### 4. Delete Bin
**DELETE** `/warehouses/{warehouse_id}/bins/{bin_id}` (Admin only)

---

## Product Endpoints

### 1. Get All Products
**GET** `/products?page=1&limit=20&category=&search=&is_active=true`

**Query Parameters:**
- `page`: Page number
- `limit`: Records per page
- `category`: Filter by category ID
- `search`: Search by SKU or name
- `is_active`: Filter by active status

**Response:**
```json
{
  "success": true,
  "data": {
    "products": [
      {
        "id": "uuid",
        "sku": "PROD-001",
        "name": "Product Name",
        "description": "Product description",
        "category_id": "uuid",
        "category_name": "Electronics",
        "unit_of_measure": "pcs",
        "cost_price": 50.00,
        "selling_price": 75.00,
        "reorder_level": 10,
        "min_stock": 5,
        "max_stock": 100,
        "is_active": true,
        "is_perishable": false,
        "created_at": "2024-07-21T10:30:00Z"
      }
    ],
    "pagination": { }
  }
}
```

### 2. Get Product by ID
**GET** `/products/{id}`

### 3. Create Product
**POST** `/products` (Admin only)

**Request Body:**
```json
{
  "sku": "PROD-001",
  "name": "Product Name",
  "description": "Product description",
  "category_id": "category-uuid",
  "unit_of_measure": "pcs",
  "cost_price": 50.00,
  "selling_price": 75.00,
  "reorder_level": 10,
  "min_stock": 5,
  "max_stock": 100,
  "is_perishable": false,
  "expiry_days": 365
}
```

### 4. Update Product
**PUT** `/products/{id}` (Admin only)

### 5. Delete Product
**DELETE** `/products/{id}` (Admin only)

---

## Stock Issues Endpoints

### 1. Get All Stock Issues
**GET** `/stock-issues?page=1&limit=10&warehouse_id=&status=pending`

**Response:**
```json
{
  "success": true,
  "data": {
    "issues": [
      {
        "id": "uuid",
        "issue_number": "ISS-001",
        "warehouse_id": "uuid",
        "warehouse_name": "Main Warehouse",
        "requested_by": "uuid",
        "requested_by_name": "John Doe",
        "status": "pending",
        "issue_date": "2024-07-21",
        "items": [
          {
            "id": "uuid",
            "product_id": "uuid",
            "product_sku": "PROD-001",
            "product_name": "Product Name",
            "requested_quantity": 10,
            "issued_quantity": 0
          }
        ],
        "created_at": "2024-07-21T10:30:00Z"
      }
    ]
  }
}
```

### 2. Create Stock Issue
**POST** `/stock-issues` (Admin, Staff)

**Request Body:**
```json
{
  "warehouse_id": "warehouse-uuid",
  "issue_date": "2024-07-21",
  "items": [
    {
      "product_id": "product-uuid",
      "requested_quantity": 10,
      "batch_number": "BATCH-001"
    }
  ],
  "notes": "Issue notes"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "issue_number": "ISS-001",
    "status": "pending"
  },
  "message": "Stock issue created successfully"
}
```

### 3. Get Stock Issue by ID
**GET** `/stock-issues/{id}`

### 4. Approve Stock Issue
**PUT** `/stock-issues/{id}/approve` (Admin only)

**Request Body:**
```json
{
  "notes": "Approved"
}
```

### 5. Reject Stock Issue
**PUT** `/stock-issues/{id}/reject` (Admin only)

**Request Body:**
```json
{
  "rejection_reason": "Reason for rejection"
}
```

### 6. Process Stock Issue (Mark as completed)
**PUT** `/stock-issues/{id}/process` (Admin, Warehouse)

**Request Body:**
```json
{
  "items": [
    {
      "id": "item-uuid",
      "issued_quantity": 10
    }
  ]
}
```

---

## Stock Receipts Endpoints

### 1. Get All Stock Receipts
**GET** `/stock-receipts?page=1&limit=10&warehouse_id=&status=pending`

### 2. Create Stock Receipt
**POST** `/stock-receipts` (Admin, Warehouse)

**Request Body:**
```json
{
  "warehouse_id": "warehouse-uuid",
  "supplier_id": "supplier-uuid",
  "purchase_order_number": "PO-001",
  "receipt_date": "2024-07-21",
  "items": [
    {
      "product_id": "product-uuid",
      "received_quantity": 100,
      "unit_cost": 50.00,
      "batch_number": "BATCH-001",
      "expiry_date": "2025-07-21"
    }
  ],
  "notes": "Receipt notes"
}
```

### 3. Get Stock Receipt by ID
**GET** `/stock-receipts/{id}`

### 4. Approve Stock Receipt
**PUT** `/stock-receipts/{id}/approve` (Admin only)

### 5. Process Stock Receipt (Putaway)
**PUT** `/stock-receipts/{id}/putaway` (Admin, Warehouse)

**Request Body:**
```json
{
  "items": [
    {
      "id": "item-uuid",
      "accepted_quantity": 100,
      "bin_id": "bin-uuid"
    }
  ]
}
```

---

## Stock Transfers Endpoints

### 1. Get All Stock Transfers
**GET** `/stock-transfers?page=1&limit=10&status=pending`

### 2. Create Stock Transfer
**POST** `/stock-transfers` (Admin, Staff)

**Request Body:**
```json
{
  "from_warehouse_id": "warehouse-uuid",
  "to_warehouse_id": "warehouse-uuid",
  "items": [
    {
      "product_id": "product-uuid",
      "requested_quantity": 50,
      "batch_number": "BATCH-001"
    }
  ],
  "notes": "Transfer notes"
}
```

### 3. Approve Stock Transfer
**PUT** `/stock-transfers/{id}/approve` (Admin only)

### 4. Send Transfer
**PUT** `/stock-transfers/{id}/send` (Admin, Warehouse of from_warehouse)

### 5. Receive Transfer
**PUT** `/stock-transfers/{id}/receive` (Admin, Warehouse of to_warehouse)

---

## Stock Adjustments Endpoints

### 1. Get All Stock Adjustments
**GET** `/stock-adjustments?page=1&limit=10&warehouse_id=&status=pending`

### 2. Create Stock Adjustment
**POST** `/stock-adjustments` (Admin, Warehouse)

**Request Body:**
```json
{
  "warehouse_id": "warehouse-uuid",
  "adjustment_type": "damage",
  "adjustment_date": "2024-07-21",
  "items": [
    {
      "product_id": "product-uuid",
      "adjustment_quantity": -10,
      "bin_id": "bin-uuid",
      "batch_number": "BATCH-001"
    }
  ],
  "reason": "Damaged during handling",
  "notes": "Adjustment notes"
}
```

### 3. Approve Stock Adjustment
**PUT** `/stock-adjustments/{id}/approve` (Admin only)

### 4. Process Stock Adjustment
**PUT** `/stock-adjustments/{id}/process` (Admin, Warehouse)

---

## Inventory Reports Endpoints

### 1. Get Current Stock Report
**GET** `/reports/current-stock?warehouse_id=&category_id=`

**Response:**
```json
{
  "success": true,
  "data": {
    "report": [
      {
        "product_id": "uuid",
        "sku": "PROD-001",
        "name": "Product Name",
        "warehouse_name": "Main Warehouse",
        "quantity_on_hand": 100,
        "quantity_reserved": 10,
        "quantity_available": 90,
        "unit_cost": 50.00,
        "total_value": 5000.00
      }
    ]
  }
}
```

### 2. Get Stock Movement Report
**GET** `/reports/stock-movements?warehouse_id=&start_date=2024-01-01&end_date=2024-07-21&movement_type=`

### 3. Get Low Stock Report
**GET** `/reports/low-stock?warehouse_id=`

### 4. Get Inventory Valuation Report
**GET** `/reports/valuation?warehouse_id=&as_of_date=2024-07-21`

### 5. Export Report
**GET** `/reports/{report_type}/export?format=pdf&warehouse_id=`

**Query Parameters:**
- `format`: pdf or xlsx
- Additional filter parameters same as report endpoint

---

## Supplier Endpoints

### 1. Get All Suppliers
**GET** `/suppliers?page=1&limit=10&search=&is_active=true`

### 2. Get Supplier by ID
**GET** `/suppliers/{id}`

### 3. Create Supplier
**POST** `/suppliers` (Admin only)

**Request Body:**
```json
{
  "name": "Supplier Name",
  "code": "SUPP-001",
  "contact_person": "Contact Name",
  "email": "contact@supplier.com",
  "phone": "1234567890",
  "address": "123 Supplier St",
  "city": "City",
  "state": "State",
  "country": "Country",
  "payment_terms": "30 days",
  "lead_time_days": 7
}
```

### 4. Update Supplier
**PUT** `/suppliers/{id}` (Admin only)

### 5. Delete Supplier
**DELETE** `/suppliers/{id}` (Admin only)

---

## Analytics Endpoints

### 1. Dashboard Summary
**GET** `/analytics/dashboard?warehouse_id=&period=month`

**Response:**
```json
{
  "success": true,
  "data": {
    "total_products": 250,
    "total_stock_value": 125000.00,
    "total_warehouses": 3,
    "low_stock_items": 12,
    "pending_issues": 5,
    "pending_receipts": 3,
    "pending_transfers": 2,
    "stock_movements_today": 45,
    "top_moving_products": [],
    "warehouse_utilization": []
  }
}
```

### 2. Stock Movement Analytics
**GET** `/analytics/stock-movements?warehouse_id=&start_date=&end_date=&product_id=`

### 3. Inventory Trend Analysis
**GET** `/analytics/trends?warehouse_id=&period=month&months=12`

---

## Error Codes

| Code | Message | Status |
|------|---------|--------|
| AUTH_001 | Invalid credentials | 401 |
| AUTH_002 | Token expired | 401 |
| AUTH_003 | Unauthorized access | 403 |
| VALID_001 | Validation error | 400 |
| NOT_FOUND_001 | Resource not found | 404 |
| CONFLICT_001 | Duplicate entry | 409 |
| SERVER_001 | Internal server error | 500 |

---

## Pagination

All list endpoints support pagination with the following parameters:
- `page`: Page number (default: 1)
- `limit`: Records per page (default: 10, max: 100)

Response includes:
```json
{
  "pagination": {
    "total": 150,
    "page": 1,
    "limit": 10,
    "pages": 15
  }
}
```

---

## Rate Limiting

- **Limit**: 100 requests per minute per user
- **Header**: `X-RateLimit-Remaining`

---

## WebSocket Events (Real-time Updates)

Connect to WebSocket at: `ws://localhost:5000`

### Events:

**stock:updated**
```json
{
  "event": "stock:updated",
  "warehouse_id": "uuid",
  "product_id": "uuid",
  "quantity_before": 100,
  "quantity_after": 95,
  "timestamp": "2024-07-21T10:30:00Z"
}
```

**issue:status_changed**
```json
{
  "event": "issue:status_changed",
  "issue_id": "uuid",
  "old_status": "pending",
  "new_status": "approved",
  "timestamp": "2024-07-21T10:30:00Z"
}
```

**low_stock:alert**
```json
{
  "event": "low_stock:alert",
  "product_id": "uuid",
  "product_name": "Product Name",
  "warehouse_id": "uuid",
  "current_stock": 5,
  "reorder_level": 10,
  "timestamp": "2024-07-21T10:30:00Z"
}
```

