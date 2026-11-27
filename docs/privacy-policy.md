# Политика конфиденциальности — черновик для юриста продавца

Текст показывается в Mini App (экран «Privacy policy», `webapp/src/pages/Privacy.tsx`) на языке магазина. Название продавца и почта подставляются из настроек режима в админке. Перед запуском юрист продавца проверяет текст на соответствие PIPEDA и законам Онтарио; правки вносятся в этот файл и в `Privacy.tsx`.

## Текст (английский — для покупателей)

The seller is {legal name}. We collect only what is needed to sell and deliver your order lawfully.

**What we collect**
- Telegram data: user ID, name, username and language, to recognise you and send order updates.
- Your province and the fact that you passed the age check. We do not store your date of birth.
- Name, phone and delivery address for each order.
- A photo of your ID, only to verify your age. It is encrypted, seen only by the store owner and deleted right after the decision, or after 30 days without one.

**Why**
To sell vaping products only to adults as required by the federal Tobacco and Vaping Products Act and provincial law, to deliver orders and to keep tax records.

**Who we share it with**
The courier or Canada Post receives only the name, phone and address needed for delivery. We never sell your data.

**Your rights**
You can delete your data in your profile. Orders stay for accounting, without your contact details. Questions: {support email}.

## Что юристу проверить
- Срок хранения заказов для налогового учёта (CRA обычно — 6 лет) и обезличивание по запросу покупателя.
- Нужно ли отдельное согласие на обработку фото документа (сейчас — явное действие покупателя «Send for verification» с пояснением на экране).
- Хранение данных за пределами Канады, если сервер не в Канаде (сообщить покупателю).
- Контакт ответственного за персональные данные (privacy officer) по PIPEDA.
