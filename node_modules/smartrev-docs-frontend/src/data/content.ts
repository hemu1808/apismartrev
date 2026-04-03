export const portalStats = [
  {
    label: "Core Domains",
    value: "7",
    detail: "Pricing, Promotions, Rebates, Discounts, Chargebacks, Quotes, Master Data"
  },
  {
    label: "Primary Integrations",
    value: "6",
    detail: "SAP, Oracle, Salesforce, Snowflake, S3, API Gateway"
  },
  {
    label: "Doc Tracks",
    value: "4",
    detail: "Business, Technical, Integration, Operations"
  },
  {
    label: "SLA Baseline",
    value: "99.9%",
    detail: "Monthly availability objective for production API"
  }
];

export const quickStart = [
  {
    title: "Authenticate",
    description: "Issue a JWT or OAuth token with pricing.read and pricing.write scopes.",
    steps: ["Register your service account", "Store secrets in AWS Secrets Manager", "Rotate credentials every 90 days"]
  },
  {
    title: "Ingest Master Data",
    description: "Sync product and customer dimensions before running quote evaluation.",
    steps: ["Push nightly batch loads", "Use idempotency keys", "Validate rejects against ingest reports"]
  },
  {
    title: "Run Pricing Flows",
    description: "Evaluate net price, promotions, rebates, and chargeback risk in one flow.",
    steps: ["Call /v1/pricing/quotes", "Persist ruleTraceId", "Expose trace details in CRM"]
  }
];

export const knowledgeArticles = [
  {
    id: "kg-pricing-governance",
    title: "Pricing Governance Model",
    audience: "Business",
    domain: "Pricing",
    updated: "2026-02-12",
    summary: "Define floor price, margin thresholds, approval chains, and exception handling.",
    highlights: [
      "Segment-specific floor price matrices",
      "Delegated approval tiers by deal size",
      "Controls for temporary and promotional overrides"
    ],
    keywords: ["governance", "price guardrails", "approvals"]
  },
  {
    id: "kg-promo-lifecycle",
    title: "Promotion Lifecycle Playbook",
    audience: "Business",
    domain: "Promotions",
    updated: "2026-02-10",
    summary: "Plan, approve, execute, and reconcile promotions with post-event ROI metrics.",
    highlights: [
      "Funding source attribution",
      "Pre-event simulation checkpoints",
      "Post-event uplift and leakage analysis"
    ],
    keywords: ["promotions", "simulation", "roi"]
  },
  {
    id: "kg-integration-patterns",
    title: "ERP and CRM Integration Patterns",
    audience: "Technical",
    domain: "Integrations",
    updated: "2026-02-09",
    summary: "Reference patterns for synchronous quote APIs and asynchronous bulk synchronization.",
    highlights: [
      "Canonical payload format for products and customers",
      "Event-driven updates with retries",
      "Dead-letter remediation workflow"
    ],
    keywords: ["integration", "sap", "salesforce", "events"]
  },
  {
    id: "kg-rebate-operations",
    title: "Rebate Program Operations",
    audience: "Operations",
    domain: "Rebates",
    updated: "2026-02-08",
    summary: "Track accruals, true-ups, and settlement reconciliation across channels.",
    highlights: [
      "Accrual posting schedule",
      "Claim validation checkpoints",
      "Settlement status visibility for finance"
    ],
    keywords: ["rebates", "accrual", "settlement"]
  },
  {
    id: "kg-chargeback-controls",
    title: "Chargeback Controls and Audit",
    audience: "Operations",
    domain: "Chargebacks",
    updated: "2026-02-06",
    summary: "Standardize dispute workflows and maintain an auditable evidence trail.",
    highlights: [
      "Automated mismatch detection",
      "SLA clocks for dispute stages",
      "Recovery trend dashboards"
    ],
    keywords: ["chargeback", "audit", "disputes"]
  },
  {
    id: "kg-api-security",
    title: "API Security and Access Policy",
    audience: "Technical",
    domain: "API",
    updated: "2026-02-04",
    summary: "Scope-based authorization, request signing strategy, and monitoring requirements.",
    highlights: [
      "Least privilege scopes",
      "Request ID propagation",
      "Threat detection and anomaly alerts"
    ],
    keywords: ["security", "jwt", "oauth", "policy"]
  }
];

export const operatingModel = [
  {
    area: "Release Management",
    standard: "Bi-weekly release train",
    owner: "Platform Engineering",
    controls: "Backward-compatible API changes and 60-day deprecation window"
  },
  {
    area: "Observability",
    standard: "Centralized logs + trace IDs",
    owner: "SRE",
    controls: "P95 latency dashboards and automated paging"
  },
  {
    area: "Data Quality",
    standard: "Contract-first validation",
    owner: "Data Platform",
    controls: "Schema validation at ingest and reject reporting"
  },
  {
    area: "Security",
    standard: "Quarterly access review",
    owner: "Security",
    controls: "Scope review, key rotation, and secret scanning"
  }
];

export const releaseNotes = [
  {
    version: "v1.4.0",
    date: "2026-02-14",
    category: "Feature",
    title: "Promotion simulation API enhancements",
    details:
      "Added simulationMode and incrementalVolumeEstimate support for promotion planning workflows."
  },
  {
    version: "v1.3.2",
    date: "2026-02-07",
    category: "Reliability",
    title: "Proxy timeout and retry observability",
    details:
      "Introduced per-request timeout controls and surfaced upstream timeout diagnostics in API responses."
  },
  {
    version: "v1.3.0",
    date: "2026-01-30",
    category: "Feature",
    title: "Chargeback claim APIs",
    details:
      "Published endpoints to create, list, and track chargeback disputes with evidence references."
  },
  {
    version: "v1.2.1",
    date: "2026-01-22",
    category: "Security",
    title: "Token scope hardening",
    details:
      "Enforced module-specific scopes for promotions.write and rebates.write operations."
  },
  {
    version: "v1.2.0",
    date: "2026-01-15",
    category: "Feature",
    title: "Rebate program and settlement coverage",
    details:
      "Added rebate program listing and settlement status query routes for finance integration."
  }
];

export const integrationBlueprint = [
  {
    system: "ERP (SAP/Oracle)",
    pattern: "Nightly batch + intraday delta",
    exchange: "Products, customers, base costs, contracts"
  },
  {
    system: "CRM (Salesforce)",
    pattern: "Real-time API",
    exchange: "Quote requests, approval decisions, trace IDs"
  },
  {
    system: "Data Lake (S3/Snowflake)",
    pattern: "Streaming + hourly snapshots",
    exchange: "Promotion outcomes, rebate accruals, margin analytics"
  }
];
