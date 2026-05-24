import { CheckoutPanel } from "@/components/checkout-panel";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function CheckoutPage({ params }: PageProps) {
  const { id } = await params;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-10">
      <header className="space-y-2 text-center">
        <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
          Checkout
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">
          Complete your reservation
        </h1>
      </header>
      <CheckoutPanel reservationId={id} />
    </main>
  );
}
