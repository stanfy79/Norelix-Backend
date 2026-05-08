export async function createPaymentIntent(data: {
  amount: number;
  token: string;
}) {
  const res = await fetch("/api/payments", {
    method: "POST",
    body: JSON.stringify(data),
    headers: { "Content-Type": "application/json" },
  });

  return res.json();
}