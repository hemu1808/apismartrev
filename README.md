# Knowledge.SmartRev

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue)](https://www.typescriptlang.org/)

A comprehensive developer portal and knowledge base for SmartRev Enterprise Revenue Management platform. Built with modern web technologies to provide API documentation, integration guides, and testing capabilities similar to enterprise knowledge portals like Pricefx Knowledge.

## 🚀 Features

### 📚 **Comprehensive Documentation**
- **API Reference**: Interactive OpenAPI 3.0 documentation with ReDoc
- **Knowledge Base**: Curated articles, integration guides, and best practices
- **Release Notes**: Versioned changelog and feature updates
- **Search & Discovery**: Full-text search across all content

### 🔧 **Developer Experience**
- **TypeScript**: Full type safety across frontend and backend
- **Modern UI**: Clean, responsive design with dark/light themes
- **Error Boundaries**: Graceful error handling and user feedback
- **Performance**: Optimized with code splitting and lazy loading

### 🛡️ **Production-Ready Security**
- **HTTP Security Headers**: CSP, HSTS, X-Frame-Options via Helmet
- **Input Validation**: Joi schema validation for all inputs
- **Rate Limiting**: Distributed Redis-based rate limiting
- **CORS Protection**: Configurable origin restrictions

### ⚡ **Scalable Architecture**
- **Redis Caching**: Distributed caching for OpenAPI specs and metadata
- **Docker Support**: Containerized deployment with multi-stage builds
- **Health Checks**: Comprehensive monitoring endpoints
- **Graceful Shutdown**: Proper cleanup on termination signals

## 🏗️ Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Frontend      │    │   Backend       │    │   OpenAPI       │
│   (React)       │◄──►│   (Node.js)     │◄──►│   Contract      │
│                 │    │                 │    │                 │
│ • API Docs      │    │ • REST API      │    │ • smartrev.v1   │
│ • Knowledge     │    │ • Proxy Service │    │ • YAML Schema   │
│ • Search        │    │ • Caching       │    │                 │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                              │
                              ▼
                       ┌─────────────────┐
                       │   Redis Cache   │
                       │   (Optional)    │
                       └─────────────────┘
```

## 📋 Prerequisites

- **Node.js** >= 20.0.0
- **npm** >= 9.0.0
- **Redis** (optional, for distributed caching)
- **Docker** (for containerized deployment)

## 🚀 Quick Start

### Local Development

1. **Clone and install dependencies:**
   ```bash
   git clone <repository-url>
   cd knowledge.smartrev
   npm install
   ```

2. **Configure environment:**
   ```bash
   cp .env.example .env
   # Edit .env with your settings
   ```

3. **Start development servers:**
   ```bash
   npm run dev
   ```

4. **Access the application:**
   - **Frontend**: http://localhost:5173
   - **Backend API**: http://localhost:4000
   - **Health Check**: http://localhost:4000/health

### Docker Deployment

1. **Build and run:**
   ```bash
   docker build -t knowledge.smartrev .
   docker run -p 4000:4000 knowledge.smartrev
   ```

2. **With Redis:**
   ```bash
   docker network create knowledge-network
   docker run -d --name redis --network knowledge-network redis:alpine
   docker run -p 4000:4000 --network knowledge-network -e REDIS_HOST=redis knowledge.smartrev
   ```

## ⚙️ Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `4000` | Server port |
| `OPENAPI_FILE` | `openapi/smartrev.v1.yaml` | OpenAPI spec file path |
| `CORS_ORIGINS` | `*` | Allowed CORS origins (comma-separated) |
| `AWS_API_BASE_URL` | - | Base URL for proxied API calls |
| `AWS_API_TOKEN` | - | Authentication token for AWS API |
| `ALLOW_CLIENT_AUTH_HEADER` | `false` | Allow client-provided auth headers |
| `REDIS_HOST` | `localhost` | Redis server hostname |
| `REDIS_PORT` | `6379` | Redis server port |
| `REDIS_DB` | `0` | Redis database number |
| `REDIS_PASSWORD` | - | Redis authentication password |
| `CACHE_OPENAPI_TTL` | `3600` | OpenAPI cache TTL (seconds) |
| `CACHE_META_TTL` | `1800` | Metadata cache TTL (seconds) |

### Security Configuration

The application includes comprehensive security measures:

- **Content Security Policy (CSP)**: Prevents XSS attacks
- **Rate Limiting**: 120 requests per minute per IP (configurable)
- **Input Sanitization**: All user inputs validated with Joi schemas
- **HTTPS Enforcement**: Redirects HTTP to HTTPS in production

## 🧪 Testing

### Backend Tests

```bash
cd backend
npm test
npm run test:watch  # Watch mode
```

### API Contract Testing

```bash
# Install Dredd globally
npm install -g dredd

# Run contract tests
dredd openapi/smartrev.v1.yaml http://localhost:4000
```

### Load Testing

```bash
# Install Artillery
npm install -g artillery

# Run load test
artillery run tests/load-test.yml
```

## 📡 API Endpoints

### Health & Status
- `GET /health` - Service health check
- `GET /docs/openapi` - OpenAPI specification
- `GET /docs/meta` - API metadata
- `GET /docs/tags` - Available tags
- `GET /docs/tags/:tag/operations` - Operations by tag
- `GET /docs/search` - Search operations

### Proxy (Authenticated)
- `ALL /proxy/*` - Proxy requests to AWS API

## 🔍 Development

### Project Structure

```
knowledge.smartrev/
├── backend/                 # Node.js API server
│   ├── src/
│   │   ├── index.ts        # Main application
│   │   └── ...
│   ├── tests/              # Backend tests
│   └── package.json
├── frontend/                # React application
│   ├── src/
│   │   ├── App.tsx         # Main component
│   │   ├── pages/          # Page components
│   │   └── ...
│   └── package.json
├── openapi/                 # API specifications
│   └── smartrev.v1.yaml
├── Dockerfile               # Container definition
├── docker-compose.yml       # Development stack
└── README.md
```

### Available Scripts

```bash
# Root level
npm run dev          # Start both frontend and backend
npm run build        # Build for production

# Backend
npm run dev          # Development server
npm run build        # TypeScript compilation
npm run test         # Run tests

# Frontend
npm run dev          # Vite dev server
npm run build        # Production build
npm run preview      # Preview production build
```

## 🚀 Deployment

### Production Checklist

- [ ] Environment variables configured
- [ ] Redis server available (recommended)
- [ ] SSL/TLS certificates installed
- [ ] Reverse proxy configured (nginx/Caddy)
- [ ] Monitoring and logging set up
- [ ] Backup strategy for Redis data

### Cloud Deployment

#### AWS ECS/Fargate
```bash
# Build and push to ECR
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin <account>.dkr.ecr.us-east-1.amazonaws.com
docker build -t knowledge.smartrev .
docker tag knowledge.smartrev:latest <account>.dkr.ecr.us-east-1.amazonaws.com/knowledge.smartrev:latest
docker push <account>.dkr.ecr.us-east-1.amazonaws.com/knowledge.smartrev:latest
```

#### Docker Compose (Development)
```yaml
version: '3.8'
services:
  app:
    build: .
    ports:
      - "4000:4000"
    environment:
      - REDIS_HOST=redis
    depends_on:
      - redis

  redis:
    image: redis:alpine
    ports:
      - "6379:6379"
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/amazing-feature`
3. Commit changes: `git commit -m 'Add amazing feature'`
4. Push to branch: `git push origin feature/amazing-feature`
5. Open a Pull Request

### Development Guidelines

- **TypeScript**: Strict mode enabled, no `any` types
- **Testing**: Minimum 80% code coverage
- **Security**: All inputs validated, no hardcoded secrets
- **Performance**: Bundle size < 500KB, Lighthouse score > 90

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- [ReDoc](https://github.com/Redocly/redoc) for API documentation
- [Express.js](https://expressjs.com/) for the web framework
- [React](https://reactjs.org/) for the frontend framework
- [Redis](https://redis.io/) for caching and rate limiting

## 📞 Support

For support and questions:
- **Documentation**: https://knowledge.smartrev/docs
- **Issues**: [GitHub Issues](https://github.com/your-org/knowledge.smartrev/issues)
- **Discussions**: [GitHub Discussions](https://github.com/your-org/knowledge.smartrev/discussions)

---

Built with ❤️ for the SmartRev developer community

# CORS origins list (comma-separated) or *
CORS_ORIGINS=http://localhost:5173

# AWS upstream for proxy (optional but recommended)
AWS_API_BASE_URL=https://your-aws-api.example.com
AWS_API_TOKEN=
ALLOW_CLIENT_AUTH_HEADER=true
ALLOWED_PROXY_PREFIX=/v1

# Proxy controls
PROXY_TIMEOUT_MS=10000
PROXY_RATE_LIMIT_MAX=120
PROXY_RATE_LIMIT_WINDOW_MS=60000
```

## Backend endpoints
- `GET /health`
- `GET /docs/openapi`
- `GET /docs/meta`
- `GET /docs/tags`
- `GET /docs/tags/:tag/operations`
- `GET /docs/search?query=&tag=`
- `ALL /proxy/*` (forwards to `AWS_API_BASE_URL`)

## Deployment on AWS
Recommended setup:
1. Frontend: Build with `npm run build --workspace frontend`, deploy static files to S3 + CloudFront.
2. Backend: Deploy to ECS/Fargate (or Lambda + API Gateway) with environment variables from Secrets Manager.
3. Route design:
   - `docs.smartreviq.com` -> CloudFront (frontend)
   - `docs-api.smartreviq.com` -> backend service
4. CI/CD:
   - Validate OpenAPI changes on pull requests.
   - Tag and publish documentation per release.

## Next refinements
- Add SSO for docs portal access.
- Add markdown/MDX content pipeline for Knowledge articles.
- Add contract testing between OpenAPI and AWS backend responses.
