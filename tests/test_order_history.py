import json
import os
import unittest
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import patch
from urllib.error import HTTPError

import app as store_app


class FakeResponse:
    def __init__(self, body=b""):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self):
        return self.body


class OrderHistoryTests(unittest.TestCase):
    user_id = "e24c5d10-0d7b-4dd5-9d82-5edda7525080"

    def setUp(self):
        self.environment = patch.dict(
            os.environ,
            {
                "STRIPE_SECRET_KEY": "sk_test_placeholder",
                "STRIPE_WEBHOOK_SECRET": "whsec_placeholder",
                "SUPABASE_URL": "https://shop.example.supabase.co",
                "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_placeholder",
                "SUPABASE_SECRET_KEY": "sb_secret_placeholder",
                "PUBLIC_BASE_URL": "https://shop.example",
            },
            clear=False,
        )
        self.environment.start()
        self.addCleanup(self.environment.stop)
        self.client = store_app.app.test_client()

    def test_expired_customer_token_cannot_create_checkout(self):
        def reject_token(request, timeout):
            raise HTTPError(request.full_url, 401, "Unauthorized", {}, BytesIO())

        with patch.object(store_app, "urlopen", new=reject_token), patch.object(
            store_app.stripe.checkout.Session, "create"
        ) as create_session:
            response = self.client.post(
                "/api/checkout/session",
                json={"cart": [{"id": 1, "quantity": 1}]},
                headers={"Authorization": "Bearer expired-token"},
            )

        self.assertEqual(response.status_code, 401)
        create_session.assert_not_called()

    def test_checkout_uses_verified_supabase_user_for_order_association(self):
        responses = iter(
            [
                FakeResponse(json.dumps({"id": self.user_id}).encode()),
                FakeResponse(
                    json.dumps(
                        [{"id": 1, "name": "Test print", "description": "A test", "price": "12.00"}]
                    ).encode()
                ),
            ]
        )
        with patch.object(
            store_app, "urlopen", new=lambda *_args, **_kwargs: next(responses)
        ), patch.object(
            store_app.stripe.checkout.Session,
            "create",
            return_value=SimpleNamespace(url="https://checkout.example"),
        ) as create_session:
            response = self.client.post(
                "/api/checkout/session",
                json={
                    "cart": [{"id": 1, "quantity": 1}],
                    "user_id": "attacker-controlled",
                },
                headers={"Authorization": "Bearer verified-token"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(create_session.call_args.kwargs["client_reference_id"], self.user_id)
        self.assertEqual(create_session.call_args.kwargs["metadata"], {"store": "woo-prints"})

    def test_guest_checkout_remains_unlinked(self):
        catalog_response = FakeResponse(
            json.dumps(
                [{"id": 1, "name": "Test print", "description": "A test", "price": "12.00"}]
            ).encode()
        )
        with patch.object(
            store_app, "urlopen", new=lambda *_args, **_kwargs: catalog_response
        ), patch.object(
            store_app.stripe.checkout.Session,
            "create",
            return_value=SimpleNamespace(url="https://checkout.example"),
        ) as create_session:
            response = self.client.post(
                "/api/checkout/session",
                json={"cart": [{"id": 1, "quantity": 1}]},
            )

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("client_reference_id", create_session.call_args.kwargs)

    def test_paid_signed_in_webhook_saves_an_order(self):
        event = {
            "type": "checkout.session.completed",
            "data": {"object": {"id": "cs_test_12345678"}},
        }
        paid_session = {
            "id": "cs_test_12345678",
            "payment_status": "paid",
            "metadata": {"store": "woo-prints"},
            "client_reference_id": self.user_id,
            "amount_total": 1400,
            "currency": "gbp",
            "created": 1765640000,
        }
        line_items = SimpleNamespace(
            data=[
                {
                    "price": {"product": {"name": "Test print"}},
                    "description": "A test",
                    "quantity": 1,
                    "amount_total": 1200,
                }
            ]
        )
        stored = {}

        def save_order(request, timeout):
            stored["payload"] = json.loads(request.data.decode())
            return FakeResponse()

        with patch.object(
            store_app.stripe.Webhook, "construct_event", return_value=event
        ), patch.object(
            store_app.stripe.checkout.Session, "retrieve", return_value=paid_session
        ), patch.object(
            store_app.stripe.checkout.Session, "list_line_items", return_value=line_items
        ), patch.object(store_app, "urlopen", new=save_order):
            response = self.client.post(
                "/api/stripe/webhook",
                data=b"{}",
                headers={"Stripe-Signature": "verified-signature"},
            )

        self.assertEqual(response.status_code, 200)
        order = stored["payload"][0]
        self.assertEqual(order["user_id"], self.user_id)
        self.assertEqual(order["payment_status"], "paid")
        self.assertEqual(order["amount_total"], 1400)
        self.assertEqual(order["items"][0]["name"], "Test print")

    def test_webhook_does_not_store_guest_checkouts(self):
        event = {
            "type": "checkout.session.completed",
            "data": {"object": {"id": "cs_test_guest"}},
        }
        guest_session = {
            "payment_status": "paid",
            "metadata": {},
        }
        with patch.object(
            store_app.stripe.Webhook, "construct_event", return_value=event
        ), patch.object(
            store_app.stripe.checkout.Session, "retrieve", return_value=guest_session
        ), patch.object(store_app, "urlopen") as save_order:
            response = self.client.post(
                "/api/stripe/webhook",
                data=b"{}",
                headers={"Stripe-Signature": "verified-signature"},
            )

        self.assertEqual(response.status_code, 200)
        save_order.assert_not_called()


if __name__ == "__main__":
    unittest.main()
