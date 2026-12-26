import OrderStoreWrapper from "./OrderStoreWrapper";
import { getPublicSettings } from "./actions/settings";
import { getTariffs, getMenuItems } from "./actions/menu-impl";
import { getPromoMaterialsAction, getDeliveryShowcaseAction } from "./actions/tariff-impl";
import { getPublicReviewsAction } from "./actions/feedback";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [publicSettings, tariffs, promoMaterials, showcaseConfig, menuItems, reviewsData] =
    await Promise.all([
      getPublicSettings(),
      getTariffs({ includeCustom: true }),
      getPromoMaterialsAction(),
      getDeliveryShowcaseAction(),
      getMenuItems(null),
      getPublicReviewsAction(),
    ]);

  return (
    <OrderStoreWrapper
      orderingMode={publicSettings.orderingMode}
      orderingCustomMessage={publicSettings.orderingCustomMessage}
      closedDeliveryDates={publicSettings.closedDeliveryDates}
      initialTariffs={tariffs}
      initialPromoMaterials={promoMaterials}
      initialShowcase={showcaseConfig}
      initialMenuItems={menuItems}
      initialReviews={reviewsData?.reviews || []}
      initialReviewsSummary={
        reviewsData?.summary || { totalCount: 0, avgRating: 5.0 }
      }
    />
  );
}
