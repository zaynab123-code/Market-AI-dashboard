
# MarketAI — AI-Powered E-Commerce Analytics Dashboard

MarketAI is a full-stack business intelligence platform that transforms e-commerce data into actionable insights using machine learning, predictive analytics, interactive visualizations, and an AI-powered conversational assistant.

## Dashboard Preview

![MarketAI Dashboard](docs/screenshots/01-overview.png)

## Key Features

- Interactive business intelligence dashboard
- Custom CSV dataset uploads
- Revenue and sales analytics
- Customer segmentation and churn analysis
- Order and seller performance tracking
- Payment and shipping analytics
- Delivery performance monitoring
- Machine learning-based sales forecasting
- Automated anomaly detection
- What-if scenario analysis
- Business reporting
- AI-powered conversational assistant
- Customizable dashboard layout

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React.js, Vite, JavaScript |
| Backend | Python, FastAPI, Uvicorn |
| Machine Learning | Scikit-learn |
| Data Processing | Pandas, NumPy, SciPy |
| Visualization | Recharts |
| Generative AI | Groq API |
| Testing | Pytest, Frontend integration tests |
| Version Control | Git, GitHub |

## Artificial Intelligence & Machine Learning

### Predictive Analytics
Forecast future business performance using historical e-commerce data.

### Anomaly Detection
Identify unusual business patterns using the Isolation Forest algorithm.

### Customer Intelligence
Analyze customer behavior, segmentation, and churn risk.

### What-if Analysis
Explore hypothetical business scenarios to support data-driven decision-making.

### AI Assistant
Ask business-related questions in natural language and receive insights through an integrated LLM-powered assistant.

## System Architecture

```mermaid
flowchart TD
    A[User] --> B[React Dashboard]
    B --> C[FastAPI Backend]
    C --> D[Data Processing]
    C --> E[Machine Learning Models]
    C --> F[Groq AI Assistant]
    D --> G[CSV Datasets]
    E --> D
```

## Dashboard Screenshots

### 1. Overview
![Overview](docs/screenshots/01-overview.png)

### 2. Dataset Management
![Data Upload](docs/screenshots/02-data-upload.png)

### 3. Orders Analytics
![Orders](docs/screenshots/03-orders.png)

### 4. Sales Analytics
![Sales](docs/screenshots/04-sales.png)

### 5. Customer Intelligence
![Customers](docs/screenshots/05-customers.png)

### 6. Seller Performance
![Sellers](docs/screenshots/06-sellers.png)

### 7. Payment Analytics
![Payments](docs/screenshots/07-payments.png)

### 8. Shipping Analytics
![Shipping](docs/screenshots/08-shipping.png)

### 9. Delivery Performance
![Delivery](docs/screenshots/09-delivery.png)

### 10. Predictive Forecasting
![Forecasting](docs/screenshots/10-forecasting.png)

### 11. Anomaly Detection
![Anomalies](docs/screenshots/11-anomalies.png)

### 12. What-if Analysis
![What-if Analysis](docs/screenshots/12-what-if.png)

### 13. Business Reports
![Reports](docs/screenshots/13-reports.png)

### 14. AI Assistant
![AI Assistant](docs/screenshots/14-ai-assistant.png)

## Repository Structure

```text
MarketAI/
├── frontend/
│   ├── src/
│   ├── tests/
│   ├── package.json
│   └── .env.example
├── backend/
│   ├── app/
│   ├── data/
│   ├── tests/
│   ├── prepare_data.py
│   ├── requirements.txt
│   └── .env.example
├── docs/
│   └── screenshots/
├── .gitignore
└── README.md
```

## Getting Started

### 1. Clone the Repository

```bash
git clone https://github.com/zaynab123-code/Market-AI-dashboard.git
cd Market-AI-dashboard
```

### 2. Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Configure the required environment variables in `.env`, including your own Groq API key.

Prepare the required dataset according to the backend documentation.

Start the backend:

```bash
python -m uvicorn app.main:app --reload --port 8000
```

### 3. Frontend Setup

Open a separate terminal from the repository root.

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open the dashboard at:

http://localhost:5173

## Dataset

The project was developed using the Brazilian E-Commerce Public Dataset by Olist.

The dataset contains information about:

- Customers
- Orders
- Products
- Sellers
- Payments
- Reviews
- Shipping and delivery

Dataset: [Olist Brazilian E-Commerce Dataset](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)

Raw datasets are excluded from this repository to reduce repository size.

## Security

- API keys are managed through environment variables.
- Private credentials are excluded from version control.
- Environment configuration templates are provided.
- AI API requests are handled through the backend.

## Future Improvements

- Cloud deployment
- Real-time data streaming
- Database integration
- Role-based access control
- Automated model retraining
- Advanced forecasting models
- Docker-based deployment
- CI/CD integration

## Author

**Rida Zainab**

Computer Science Student | AI/ML & Software Engineering Enthusiast

- [GitHub](https://github.com/zaynab123-code)
- [LinkedIn](https://www.linkedin.com/in/rida-zainab-589790351/)

---

If you find this project useful, consider giving the repository a star.
