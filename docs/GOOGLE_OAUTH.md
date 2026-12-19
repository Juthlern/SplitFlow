# Вход через Google для пилота SplitFlow

OAuth (Open Authorization) позволяет участнику войти с существующим Google-аккаунтом. Google подтверждает его идентичность, Supabase создаёт или связывает Auth-пользователя, а SplitFlow использует собственную сессию Supabase. Доступ к расходам по-прежнему определяется членством в группе.

## 1. Google Cloud, выполняет владелец

1. Откройте [Google Cloud Console](https://console.cloud.google.com/) под существующей учётной записью. Создайте проект `SplitFlow` либо выберите специально выделенный проект. Биллинг и платные API не требуются.
2. Откройте [Google Auth Platform](https://console.cloud.google.com/auth/overview) → **Get started / Branding**. Укажите название приложения `SplitFlow`, существующий email для связи с пользователями и email для уведомлений разработчика. Прочитайте условия Google и подтвердите их вручную.
3. В **Audience** выберите **External**, статус **Testing**. При наличии списка Test users добавьте согласованные Google-адреса владельца и участников пилота. Для базовых разрешений идентификации Google делает исключение из ограничения тестового списка, поэтому доступность приложения и приглашения в группы контролируются отдельно. [Google Auth Platform — Audience](https://support.google.com/cloud/answer/15549945)
4. В **Data Access → Add or Remove Scopes** оставьте только:
   - `openid`
   - `https://www.googleapis.com/auth/userinfo.email`
   - `https://www.googleapis.com/auth/userinfo.profile`
5. Откройте [Clients](https://console.cloud.google.com/auth/clients) → **Create client** → **Web application**, название `SplitFlow Web`.
6. В **Authorized JavaScript origins** добавьте `https://split-flow-zeta.vercel.app` и, для локальной разработки с той же облачной базой, `http://localhost:3000`.
7. В **Authorized redirect URIs** добавьте ровно:

   ```text
   https://fyrplqlsoukmgbzhvqfd.supabase.co/auth/v1/callback
   ```

8. Нажмите Create. Сохраните Client ID и Client Secret в менеджере паролей. В Google Cloud используется callback Supabase, который принимает ответ Google. Приложение получает код уже через отдельный callback Supabase → SplitFlow.

Документация: [Настройка Google в Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google), [Google Auth consent screen](https://developers.google.com/workspace/guides/configure-oauth-consent).

### Карточка Proton Pass

| Поле | Значение |
|---|---|
| Тип | Secure note |
| Название | SplitFlow — Google OAuth (Supabase) |
| URL в заметке | https://console.cloud.google.com/auth/clients |
| Client ID | Скопировать из Google Cloud |
| Client Secret | Скопировать из Google Cloud |
| Заметка | Web application; project SplitFlow; callback Supabase; scopes openid/email/profile |

## 2. Supabase, выполняет владелец

1. Откройте [Authentication → Sign In / Providers](https://supabase.com/dashboard/project/fyrplqlsoukmgbzhvqfd/auth/providers) → Google.
2. Сверьте Callback URL с URI в Google Cloud. Включите Google и вставьте Client ID и Client Secret вручную. Сохраните. Оставьте проверку nonce и обязательность email в их безопасных настройках (если показаны соответствующие переключатели).
3. В [Authentication → URL Configuration](https://supabase.com/dashboard/project/fyrplqlsoukmgbzhvqfd/auth/url-configuration) оставьте Site URL `https://split-flow-zeta.vercel.app`. Проверьте уже добавленные и добавьте недостающие точные Redirect URLs:

   ```text
   https://split-flow-zeta.vercel.app/auth/callback
   http://localhost:3000/auth/callback
   https://split-flow-zeta.vercel.app/auth/confirm
   http://localhost:3000/auth/confirm
   ```

4. Оставьте Email provider, Confirm email и существующие политики RLS включёнными.
5. Согласуйте применение новой миграции `20261219010000_checkpoint06b_google_profile.sql` через версионируемый Supabase migration workflow до первой регистрации Google. Она даёт новым участникам отображаемое имя; существующие профили сохраняются. После применения сверить историю облака и репозитория.

Client Secret используется только самим Supabase Auth. В Vercel и `.env.local` достаточно уже существующих Supabase URL, publishable key и `APP_ORIGIN`; Google-учётные данные туда добавлять не требуется. По умолчанию кнопки, серверный OAuth action и callback отключены через `GOOGLE_OAUTH_ENABLED=false`. После успешной настройки провайдера и согласования развёртывания задайте `GOOGLE_OAUTH_ENABLED=true` на сервере и пересоберите приложение. В режиме защиты Google остаётся отключённым. SMTP остаётся отдельной задачей.

## 3. Развёртывание и проверка

После отдельного согласования публикации ветки, миграции и обновления Vercel проверьте:

1. `/login` и `/register`: нажмите «Продолжить с Google», выберите контролируемый Google-аккаунт. В окне согласия должны быть только базовые сведения идентификации.
2. В том же браузере возврат через `/auth/callback` должен открыть `/groups`; профиль содержит имя Google. Повторный вход сохраняет тот же профиль и группы. При существующей подтверждённой учётной записи с тем же email Supabase выполняет штатную автоматическую привязку идентичностей.
3. Отмена Google consent, невалидный или истёкший callback приводят к понятному сообщению с возможностью повторить вход. Переход на `/groups` гостем по-прежнему требует авторизации.
4. Создайте синтетическую группу и проверьте вступление второго пользователя через приглашение. В отдельной сессии участник без приглашения должен получать отказ в чтении.
5. Выйдите, загрузите защищённый URL, войдите снова. Повторите на мобильном устройстве и из сети без VPN. После этого запускайте [пилот](TEST_PLAN.md#checkpoint-06b--production-and-pilot).

Проверка настоящего письма регистрации email/password остаётся отдельной задачей SF-03.
