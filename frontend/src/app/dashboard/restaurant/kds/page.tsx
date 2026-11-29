import { Suspense } from "react";
import { KdsContainer } from "@/features/restaurant/presentation/KdsContainer";

export default function RestaurantKdsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-5 space-y-5 bg-[#F7F3EC] min-h-[calc(100vh-3.5rem)]">
          <div className="flex items-center gap-6 border-b border-[#E5DCCF] pb-4">
            <div className="h-8 w-48 animate-pulse rounded-md bg-[#EEE7DD]" />
            <div className="h-8 w-64 animate-pulse rounded-md bg-[#EEE7DD]" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            <div className="h-56 animate-pulse rounded-md bg-[#EEE7DD]" />
            <div className="h-56 animate-pulse rounded-md bg-[#EEE7DD]" />
            <div className="h-56 animate-pulse rounded-md bg-[#EEE7DD]" />
          </div>
        </div>
      }
    >
      <KdsContainer />
    </Suspense>
  );
}
