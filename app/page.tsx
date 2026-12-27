import OrderStoreWrapper from "./OrderStoreWrapper";
import { getPublicSettings } from "./actions/settings";
import { getTariffs, getMenuItems } from "./actions/menu-impl";
import { getPromoMaterialsAction, getDeliveryShowcaseAction } from "./actions/tariff-impl";
import { getPublicReviewsAction } from "./actions/feedback";
import { getPromoBannersConfig } from "./actions/appearance";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [
    publicSettings,
    tariffs,
    promoMaterials,
    showcaseConfig,
    menuItems,
    reviewsData,
    promoBanners,
  ] = await Promise.all([
    getPublicSettings(),
    getTariffs({ includeCustom: true }),
    getPromoMaterialsAction(),
    getDeliveryShowcaseAction(),
    getMenuItems(null),
    getPublicReviewsAction(),
    getPromoBannersConfig(),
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
      initialPromoBanners={promoBanners}
      initialReviews={reviewsData?.reviews || []}
      initialReviewsSummary={
        reviewsData?.summary || { totalCount: 0, avgRating: 5.0 }
      }
    />
  );
}
