---
type: Incident
title: Online Boutique checkout-api failure due to invalid signingProfile and disabled circuit breaker in payment-config.json
description: Commit 01616fea72a698a7afe68af407ded913dc4d56a7 updated checkout-api/payment-config.json to use an invalid signingProfile 'v9-missing' and disabled the circuit breaker, leading to startup failure and checkout service disruption.
resource: docker-ecommerce/checkout-api
tags:
    - runlore
    - incident
    - deployment
    - docker-ecommerce
timestamp: "2026-12-13T09:48:56Z"
status: active
last_validated: "2026-12-13"
fingerprint: 6f93a0dd5e96cbc5eeea9ef191484888e69c053470355c8fb11878b38d87a2ac
confidence: 0.95
provenance:
    - 01616fea72a698a7afe68af407ded913dc4d56a7
origin: runlore
---

## Decision

- **why keep:** Commit 01616fea72a698a7afe68af407ded913dc4d56a7 updated checkout-api/payment-config.json to use an invalid signingProfile 'v9-missing' and disabled the circuit breaker, leading to startup failure and checkout service disruption.
- **confidence:** 95%
- **provenance:** 01616fea72a698a7afe68af407ded913dc4d56a7

## Symptom

Online Boutique checkout-api failure due to invalid signingProfile and disabled circuit breaker in payment-config.json

Affected resource: Deployment docker-ecommerce/checkout-api

## Investigate

- Commit 01616fe switched checkout-api/payment-config.json signingProfile to non-existent 'v9-missing' and disabled circuit breaker, causing unhandled startup failure and HTTP 500/503 errors on POST /api/checkout.
- pod_status shows checkout-api-0 in CrashLoopBackOff state.
- query_logs shows 'checkout-api: ERROR unhandled startup failure'.

## Cause

1. **Commit 01616fea72a698a7afe68af407ded913dc4d56a7 updated checkout-api/payment-config.json to use an invalid signingProfile 'v9-missing' and disabled the circuit breaker, leading to startup failure and checkout service disruption.** (95%) — change: [01616fea72a698a7afe68af407ded913dc4d56a7](https://github.com/shree1071/fulcrum-online-boutique/compare/d1a94af5a0d799c8b671437c45243a4ac70d971b...01616fea72a698a7afe68af407ded913dc4d56a7)

## Resolution

- Revert commit 01616fe to restore valid signingProfile 'v2-prod' and enable the circuit breaker. (reversible=true)

## Citations

[1] 01616fea72a698a7afe68af407ded913dc4d56a7

