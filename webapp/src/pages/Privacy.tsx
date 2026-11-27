// Политика конфиденциальности (черновик для юриста продавца; источник — docs/privacy-policy.md)
import { TopBar } from '../components/common';
import { useI18n } from '../i18n';
import { useSession } from '../state/session';

export function Privacy() {
  const { shop } = useSession();
  const { t, locale } = useI18n();
  const seller = shop.regulated?.sellerLegalName || shop.name;
  const email = shop.regulated?.supportEmail;
  const contact = email ? <a href={`mailto:${email}`}>{email}</a> : shop.phone;

  if (locale === 'ru') {
    return (
      <main className="page privacy">
        <TopBar title={t('privacy.title')} />
        <article className="prose">
          <p>Продавец — {seller}. Мы собираем только то, что нужно для законной продажи и доставки заказа.</p>
          <h2>Что мы получаем</h2>
          <ul>
            <li>Данные Telegram: id, имя, ник, язык — чтобы узнавать вас и отправлять статусы заказа.</li>
            <li>Провинцию и факт прохождения возрастного шлюза. Дату рождения не храним.</li>
            <li>Имя, телефон и адрес доставки — для заказа.</li>
            <li>Фото документа — только для проверки возраста. Оно шифруется, его видит только владелец магазина, и оно удаляется сразу после решения или через 30 дней без решения.</li>
          </ul>
          <h2>Зачем</h2>
          <p>Чтобы продавать вейп-продукцию только совершеннолетним, как требуют федеральный закон TVPA и закон провинции, доставлять заказы и вести учёт для налогов.</p>
          <h2>Кому передаём</h2>
          <p>Курьеру или Canada Post — только имя, телефон и адрес для доставки. Документы и данные не продаём.</p>
          <h2>Ваши права</h2>
          <p>Удалить свои данные можно в профиле. Заказы остаются для учёта, но без ваших контактов. Вопросы: {contact}.</p>
        </article>
      </main>
    );
  }

  return (
    <main className="page privacy">
      <TopBar title={t('privacy.title')} />
      <article className="prose">
        <p>The seller is {seller}. We collect only what is needed to sell and deliver your order lawfully.</p>
        <h2>What we collect</h2>
        <ul>
          <li>Telegram data: user ID, name, username and language, to recognise you and send order updates.</li>
          <li>Your province and the fact that you passed the age check. We do not store your date of birth.</li>
          <li>Name, phone and delivery address for each order.</li>
          <li>A photo of your ID, only to verify your age. It is encrypted, seen only by the store owner and deleted right after the decision, or after 30 days without one.</li>
        </ul>
        <h2>Why</h2>
        <p>To sell vaping products only to adults as required by the federal Tobacco and Vaping Products Act and provincial law, to deliver orders and to keep tax records.</p>
        <h2>Who we share it with</h2>
        <p>The courier or Canada Post receives only the name, phone and address needed for delivery. We never sell your data.</p>
        <h2>Your rights</h2>
        <p>You can delete your data in your profile. Orders stay for accounting, without your contact details. Questions: {contact}.</p>
      </article>
    </main>
  );
}
