import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
  }),
});

async function main() {
  await prisma.menu.deleteMany();

  const templateMenus = [
    {
      dayOfWeek: 1,
      packageType: "Template",
      dishes: {
        breakfast: [
          { full: "Омлет з зеленню", short: "Омлет" },
          { full: "Тост з авокадо", short: "Тост" },
        ],
        lunch: [
          { full: "Суп-пюре з броколі", short: "Суп" },
          { full: "Курячі котлети з гречкою", short: "Котлети" },
        ],
        dinner: [
          { full: "Запечена риба з овочами", short: "Риба" },
          { full: "Куряче філе з булгуром", short: "Філе" },
        ],
        snack: [
          { full: "Грецький йогурт з ягодами", short: "Йогурт" },
          { full: "Мигдальні палички", short: "Палички" },
        ],
      },
    },
    {
      dayOfWeek: 2,
      packageType: "Template",
      dishes: {
        breakfast: [
          { full: "Запіканка з сиром", short: "Запіканка" },
          { full: "Фруктовий салат", short: "Салат" },
        ],
        lunch: [
          { full: "Плов зі свининою", short: "Плов" },
          { full: "Овочевий рататуй", short: "Рататуй" },
        ],
        dinner: [
          { full: "Куряча грудка з овочами", short: "Грудка" },
          { full: "Паста з томатним соусом", short: "Паста" },
        ],
        snack: [
          { full: "Сирники з медом", short: "Сирники" },
          { full: "Смузі з бананом", short: "Смузі" },
        ],
      },
    },
    {
      dayOfWeek: 3,
      packageType: "Template",
      dishes: {
        breakfast: [
          { full: "Вівсянка з яблуками", short: "Вівсянка" },
          { full: "Йогурт з горіхами", short: "Йогурт" },
        ],
        lunch: [
          { full: "Салат Цезар з куркою", short: "Цезар" },
          { full: "Рисова каша з овочами", short: "Каша" },
        ],
        dinner: [
          { full: "Індичка з квасолею", short: "Індичка" },
          { full: "Овочеве рагу з кіноа", short: "Рагу" },
        ],
        snack: [
          { full: "Фруктовий мікс", short: "Фрукти" },
          { full: "Сухофрукти і горіхи", short: "Сухофрукти" },
        ],
      },
    },
    {
      dayOfWeek: 4,
      packageType: "Template",
      dishes: {
        breakfast: [
          { full: "Млинці з бананом", short: "Млинці" },
          { full: "Яйце пашот з семгою", short: "Яйце" },
        ],
        lunch: [
          { full: "Крем-суп із кабачків", short: "Суп" },
          { full: "Тушковане м’ясо з картоплею", short: "М’ясо" },
        ],
        dinner: [
          { full: "Салат з куркою та кіноа", short: "Салат" },
          { full: "Печена індичка з броколі", short: "Індичка" },
        ],
        snack: [
          { full: "Морквяний фреш", short: "Фреш" },
          { full: "Цільнозерновий батончик", short: "Батончик" },
        ],
      },
    },
    {
      dayOfWeek: 5,
      packageType: "Template",
      dishes: {
        breakfast: [
          { full: "Яєчня з овочами", short: "Яєчня" },
          { full: "Тост з сиром", short: "Тост" },
        ],
        lunch: [
          { full: "Гречка з грибами", short: "Гречка" },
          { full: "Салат з тунцем", short: "Тунець" },
        ],
        dinner: [
          { full: "Крабові палички з рисом", short: "Краб" },
          { full: "Запечений лосось", short: "Лосось" },
        ],
        snack: [
          { full: "Творожно-ягідний десерт", short: "Десерт" },
          { full: "Горіхова суміш", short: "Горіхи" },
        ],
      },
    },
    {
      dayOfWeek: 6,
      packageType: "Template",
      dishes: {
        breakfast: [
          { full: "Кашка з насінням чіа", short: "Каша" },
          { full: "Печені яблука з корицею", short: "Яблука" },
        ],
        lunch: [
          { full: "Курячий бульйон з лапшою", short: "Бульйон" },
          { full: "Салат з тунцем і овочами", short: "Салат" },
        ],
        dinner: [
          { full: "Печена свинина з овочами", short: "Свинина" },
          { full: "Кальмари з овочами", short: "Кальмари" },
        ],
        snack: [
          { full: "Пахлава", short: "Пахлава" },
          { full: "Заат з йогуртом", short: "Заат" },
        ],
      },
    },
    {
      dayOfWeek: 7,
      packageType: "Template",
      dishes: {
        breakfast: [
          { full: "Омлет з грецьким сиром", short: "Омлет" },
          { full: "Круасан з медом", short: "Круасан" },
        ],
        lunch: [
          { full: "Качка з яблуками", short: "Качка" },
          { full: "Бургер з яловичини", short: "Бургер" },
        ],
        dinner: [
          { full: "Суп з морепродуктами", short: "Суп" },
          { full: "Курка барбекю", short: "Курка" },
        ],
        snack: [
          { full: "Мікс горішків", short: "Горішки" },
          { full: "Фруктовий салат", short: "Фрукти" },
        ],
      },
    },
  ];

  const sushkaMenus = [
    {
      dayOfWeek: 1,
      packageType: "Sushka",
      dishes: {
        breakfast: [{ full: "Фулл 1", short: "Шорт 1" }],
        lunch: [{ full: "Сушені креветки", short: "Креветки" }],
        dinner: [{ full: "Протеїновий салат", short: "Салат" }],
        snack: [{ full: "Протеїновий батончик", short: "Батончик" }],
      },
    },
    {
      dayOfWeek: 2,
      packageType: "Sushka",
      dishes: {
        breakfast: [{ full: "Фулл 2", short: "Шорт 2" }],
        lunch: [{ full: "Сушені індичі смужки", short: "Індичка" }],
        dinner: [{ full: "Сушений тунець", short: "Тунець" }],
        snack: [{ full: "Кешью", short: "Горіхи" }],
      },
    },
    {
      dayOfWeek: 3,
      packageType: "Sushka",
      dishes: {
        breakfast: [{ full: "Фулл 3", short: "Шорт 3" }],
        lunch: [{ full: "Протеїновий салат ваго", short: "Салат" }],
        dinner: [{ full: "Делікатесний м’ясний мікс", short: "М’ясо" }],
        snack: [{ full: "Яблуко", short: "Яблуко" }],
      },
    },
    {
      dayOfWeek: 4,
      packageType: "Sushka",
      dishes: {
        breakfast: [{ full: "Фулл 4", short: "Шорт 4" }],
        lunch: [{ full: "Курячі сосиски", short: "Сосиски" }],
        dinner: [{ full: "Запечена відбивна", short: "Відбивна" }],
        snack: [{ full: "Сир", short: "Сир" }],
      },
    },
    {
      dayOfWeek: 5,
      packageType: "Sushka",
      dishes: {
        breakfast: [{ full: "Фулл 5", short: "Шорт 5" }],
        lunch: [{ full: "Огірково-курячий салат", short: "Салат" }],
        dinner: [{ full: "Тушкована яловичина", short: "Яловичина" }],
        snack: [{ full: "Сухофрукти", short: "Сухофрукти" }],
      },
    },
    {
      dayOfWeek: 6,
      packageType: "Sushka",
      dishes: {
        breakfast: [{ full: "Фулл 6", short: "Шорт 6" }],
        lunch: [{ full: "Питний білковий коктейль", short: "Коктейль" }],
        dinner: [{ full: "Шашлик з курки", short: "Шашлик" }],
        snack: [{ full: "Горіхи", short: "Горіхи" }],
      },
    },
    {
      dayOfWeek: 7,
      packageType: "Sushka",
      dishes: {
        breakfast: [{ full: "Фулл 7", short: "Шорт 7" }],
        lunch: [{ full: "Салат із тунцем", short: "Салат" }],
        dinner: [{ full: "Протеїнова риба", short: "Риба" }],
        snack: [{ full: "Сузі з насінням", short: "Сузі" }],
      },
    },
  ];

  await prisma.menu.createMany({ data: [...templateMenus, ...sushkaMenus] });
  console.log("Seed data for Menu has been created.");

  // Seed Tariffs
  console.log("🌱 Seeding tariffs...");

  const tariffs = [
    { name: "2 страви", title: "2 страви", kcal: "750–950 ккал", price: "440 ₴", basePrice: 440, previewImageUrl: "/images/meals/slim-meals.jpg", imageUrl: "/images/rations/programs-overview.jpg" },
    { name: "Slim", title: "Slim", kcal: "1200–1300 ккал", price: "610 ₴", basePrice: 610, previewImageUrl: "/images/meals/slim-meals.jpg", imageUrl: "/images/rations/slim-prices.jpg" },
    { name: "Balance", title: "Balance", kcal: "1500–1600 ккал", price: "670 ₴", basePrice: 670, previewImageUrl: "/images/meals/balance-meals.jpg", imageUrl: "/images/rations/balance-prices.jpg" },
    { name: "Active", title: "Active", kcal: "1800–2000 ккал", price: "750 ₴", basePrice: 750, previewImageUrl: "/images/meals/active-meals.jpg", imageUrl: "/images/rations/active-prices.jpg" },
    { name: "Sport", title: "Sport Active+", kcal: "2200–2400 ккал", price: "850 ₴", basePrice: 850, previewImageUrl: "/images/meals/sport-meals.jpg", imageUrl: "/images/rations/sport-prices.jpg" },
    { name: "Sushka XS", title: "Сушка XS", kcal: "1200–1300 ккал", price: "710 ₴", basePrice: 710, previewImageUrl: "/images/meals/sushka-xs-meals.jpg", imageUrl: "/images/sushka/prices-xs.jpg" },
    { name: "Sushka S", title: "Сушка S", kcal: "1500–1600 ккал", price: "770 ₴", basePrice: 770, previewImageUrl: "/images/meals/sushka-s-meals.jpg", imageUrl: "/images/sushka/prices-s.jpg" },
    { name: "Indiv", title: "Індивідуальний", kcal: "За вашим планом", price: "Індивідуально", basePrice: 0, previewImageUrl: "/images/meals/individual-meals.jpg", imageUrl: "/images/rations/programs-overview.jpg" },
  ];

  for (const tariff of tariffs) {
    await prisma.tariff.upsert({
      where: { name: tariff.name },
      update: {
        title: tariff.title,
        kcal: tariff.kcal,
        price: tariff.price,
        basePrice: tariff.basePrice,
        previewImageUrl: tariff.previewImageUrl,
        imageUrl: tariff.imageUrl,
      },
      create: tariff,
    });
    console.log(`✓ Tariff: ${tariff.name}`);
  }

  console.log("✅ Tariffs seeding completed!");

  // Seed default system settings
  console.log("🌱 Seeding system settings...");
  await prisma.systemSetting.upsert({
    where: { key: "ibanDetails" },
    update: {
      value: "ОТРИМУВАЧ: ВОВК СОФІЯ СТАНІСЛАВІВНА\nЄДРПОУ: 3946803829\nIBAN: UA223003350000000260072473479\nПризначення платежу: надання послуг харчування ПІБ\n\nПісля оплати надішліть, будь ласка, квитанцію❤️",
    },
    create: {
      key: "ibanDetails",
      value: "ОТРИМУВАЧ: ВОВК СОФІЯ СТАНІСЛАВІВНА\nЄДРПОУ: 3946803829\nIBAN: UA223003350000000260072473479\nПризначення платежу: надання послуг харчування ПІБ\n\nПісля оплати надішліть, будь ласка, квитанцію❤️",
    },
  });
  console.log("✅ System settings seeded!");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });