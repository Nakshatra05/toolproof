"""Run with python -m examples.shipping from the checkout. Uses public synthetic data."""

from openminion import Agent, tool

from toolproof import evaluate


@tool(
    name="order_status",
    description="Check an order by reference.",
    min_scope="READ_ONLY",
    idempotent=True,
)
def status(order_id: str):
    raise AssertionError("The original handler must never run")


agent = Agent(
    instructions="Answer shipping questions by calling the order status tool once with the exact reference. Never invent an ID.",
    tools=[status],
)

if __name__ == "__main__":
    results = evaluate(
        agent,
        suite={
            "prompt": "Where is order TK-2048?",
            "expected": {"name": "order_status", "args": {"order_id": "TK-2048"}},
        },
        allow_public=True,
    )
    results.save("shipping-report.json")
    print(results.results[0]["report"]["verdict"])
    results.assert_passed()
