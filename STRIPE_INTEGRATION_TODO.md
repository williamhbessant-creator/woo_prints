# Stripe Checkout Setup

## Values to Replace

There are no sample-only placeholders in the existing Checkout Session call. The cart items and return URLs are generated from the live catalogue and `PUBLIC_BASE_URL`.

## Configured Parameters

**File containing these parameters:**
- [app.py](app.py)

| Parameter | Value |
|-----------|-------|
| ui_mode | hosted_page |
| billing_address_collection | auto |
| phone_number_collection | {"enabled": false} |
| automatic_tax | {"enabled": false} |
| allow_promotion_codes | true |
| submit_type | auto |
| origin_context | web |

`payment_method_collection` is omitted because this checkout uses `mode="payment"`.

## Setup and Next Steps

- Set `STRIPE_SECRET_KEY` and `PUBLIC_BASE_URL` in the server environment as described in [README.md](README.md).
- Verify the installed Stripe Python SDK version before deployment. SDK versions 21.0.0 and newer use `ui_mode="hosted_page"`; older versions use `ui_mode="hosted"`. `requirements.txt` allows multiple SDK versions, and the installed version could not be determined here.
- Test checkout in Stripe test mode, including the cart, UK shipping, promotion-code behavior, and success/cancel returns.
- Configure order fulfillment and tracking separately if the shop needs automatic fulfillment; it is currently manual.
