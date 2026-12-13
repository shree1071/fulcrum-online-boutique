---
type: Incident
title: EcommerceStorefrontDown
description: An active Fulcrum fault mode (http_500) was injected into fulcrum-checkout-api, causing the checkout pipeline and its health endpoint to return HTTP 503 and bringing down the storefront.
resource: docker-ecommerce/checkout-api
tags:
    - runlore
    - incident
    - deployment
    - docker-ecommerce
timestamp: "2026-12-13T04:42:21Z"
fingerprint: a5eaaa8fb840bad62fbb96666160c33d8cd753eb7d8d0b549047e3f97afa1544
confidence: 0.95
origin: runlore
---

## Decision

- **why keep:** An active Fulcrum fault mode (http_500) was injected into fulcrum-checkout-api, causing the checkout pipeline and its health endpoint to return HTTP 503 and bringing down the storefront.
- **confidence:** 95%

## Symptom

EcommerceStorefrontDown

Affected resource: Deployment docker-ecommerce/checkout-api

## Investigate

- what_changed returned live runtime state: storefront_http=503 healthy=false fault_mode="http_500" error="Injected fault active (http_500): checkout pipeline returning HTTP 500/503"
- query_logs showed: 2026-12-13T04:42:10.051Z [ERROR] checkout-api(v2.4.1): Fault mode switched to 'http_500' and continuous healthcheck failures returning HTTP 503

## Cause

1. **An active Fulcrum fault mode (http_500) was injected into fulcrum-checkout-api, causing the checkout pipeline and its health endpoint to return HTTP 503 and bringing down the storefront.** (95%)

## Resolution

- No action suggested by the investigation.

