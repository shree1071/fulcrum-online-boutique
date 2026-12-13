---
type: Incident
title: EcommerceStorefrontDown due to active Fulcrum HTTP 500 injected fault on checkout-api
description: An intentional Fulcrum live fault testing mode ('http_500') was activated on checkout-api at 2026-12-13T04:32:32Z, causing health checks and API requests to return HTTP 503.
resource: docker-ecommerce/checkout-api
tags:
    - runlore
    - incident
    - deployment
    - docker-ecommerce
timestamp: "2026-12-13T04:32:42Z"
fingerprint: a5eaaa8fb840bad62fbb96666160c33d8cd753eb7d8d0b549047e3f97afa1544
confidence: 1
origin: runlore
---

## Decision

- **why keep:** An intentional Fulcrum live fault testing mode ('http_500') was activated on checkout-api at 2026-12-13T04:32:32Z, causing health checks and API requests to return HTTP 503.
- **confidence:** 100%

## Symptom

EcommerceStorefrontDown due to active Fulcrum HTTP 500 injected fault on checkout-api

Affected resource: Deployment docker-ecommerce/checkout-api

## Investigate

- query_logs returned 'checkout-api(v2.4.1): Fault mode switched to \'http_500\'' and 'Healthcheck failing under injected fault=http_500' at 2026-12-13T04:32:32.653Z
- what_changed reported live runtime state 'storefront_http=503 healthy=false fault_mode="http_500" error="Injected fault active (http_500): checkout pipeline returning HTTP 500/503"'

## Cause

1. **An intentional Fulcrum live fault testing mode ('http_500') was activated on checkout-api at 2026-12-13T04:32:32Z, causing health checks and API requests to return HTTP 503.** (100%)

## Resolution

- Switch the fault_mode back to healthy via the Fulcrum test control plane or API endpoint. (reversible=true)

