# Liquidity Vault

Сквозной учебный проект по Solana (недели 8–15). Основа — шаблон преподавателя 0xnurda/vault-dev.


## Team Members

| Участники | GitHub | 
|--------|--------|
| Aiman Yerlan | [@aimanyerlan](https://github.com/aimanyerlan) | 
| Ulzhan | [@seutapol](https://github.com/seutapol) |


Program ID (devnet): `GUCvUxSVPPYudrxDT3RLf3ESEwmiFDJ273iwqoNm1YV2`

---
## Неделя 8. Каркас vault

### Что сделано

Написала каркас vault на Anchor 0.31.1. Админ создаёт vault для одного SPL-токена: сразу появляются настройки vault, хранилище токенов и share-токен. Каждый пользователь может создать свою карточку внутри vault. Денег пока никто не вносит, это только структура аккаунтов, на которой будут стоять депозит и вывод следующих недель.

### Схема аккаунтов

```
admin (кошелёк)
  │ вызывает initialize_vault и платит за аккаунты
  ▼
VaultState (PDA)
  ├── authority ──► vault_tokens (токен-аккаунт: сюда лягут внесённые токены)
  ├── mint authority ──► share_mint (share-токен, 6 знаков)
  └── на него ссылается ──► UserCard (PDA, по одной на каждого пользователя)
```

| Аккаунт | Seeds | Что хранит | Кто им распоряжается |
|---|---|---|---|
| VaultState | `["vault", token_mint]` | admin, token_mint, адреса хранилища и share mint, bump, paused | программа; паузу ставит только админ |
| vault_tokens | `["vault_tokens", token_mint]` | внесённые токены | VaultState (PDA) |
| share_mint | `["share_mint", token_mint]` | share-токены | VaultState (PDA) — единственный mint authority |
| UserCard | `["user_card", vault_state, user]` | vault, owner, bump, created_at | пользователь, закрыть может только он |

Главная идея недели: хранилищем и share-токеном владеет PDA `VaultState`. У PDA нет приватного ключа, поэтому подписать за неё может только сама программа. Ни админ, ни кто-то другой не может своей подписью забрать токены или напечатать share-токены.

### Инструкции

| Инструкция | Кто вызывает | Что делает |
|---|---|---|
| `initialize_vault` | админ | создаёт VaultState, хранилище и share mint |
| `create_user_card` | пользователь | создаёт карточку; на паузе падает с ошибкой `VaultPaused` |
| `close_user_card` | владелец карточки | закрывает карточку, рента возвращается ему |
| `set_paused(bool)` | только админ | включает и выключает паузу |

### Мои доработки к заданию

- `created_at`: в карточке хранится время создания (`Clock::get()?.unix_timestamp`).
- `close_user_card`: закрытие карточки с возвратом ренты (`close = user`). Seeds включают адрес пользователя, поэтому чужую карточку закрыть нельзя.
- `paused`: флаг в VaultState и инструкция `set_paused`. Работает только для админа (`has_one = admin`), при паузе новые карточки не создаются.

### Ссылки в Explorer (devnet)

Адреса из одного запуска `yarn test` (каждый запуск создаёт новый vault).

- Программа: https://explorer.solana.com/address/GUCvUxSVPPYudrxDT3RLf3ESEwmiFDJ273iwqoNm1YV2?cluster=devnet
- Токен vault (тестовый): https://explorer.solana.com/address/3xpkSK5W2n3QN7TajMdMN4cfo3w2gxQNR966KD46X5ux?cluster=devnet
- VaultState: https://explorer.solana.com/address/JDDnXB2X2JXap1p1iMhayA3DEDnmw6Co8T73QFa5A4rC?cluster=devnet
- Хранилище токенов: https://explorer.solana.com/address/JBEjXMNjzaC1aW3KQuK3X21v2URAjq1j9EATp62qzj8n?cluster=devnet
- Share mint: https://explorer.solana.com/address/FrvkDzt2AZCAudwzijeZ2M7wgA7853nAHgk5zUhW5qz5?cluster=devnet
- Карточка пользователя A: https://explorer.solana.com/address/2Ae2itUf3jjeEe4z5XqncWKkC2rmpRRACdiruf9BmvRc?cluster=devnet
- Карточка пользователя B: https://explorer.solana.com/address/HhZQNH2U5EtzyCZZ728pcsCTr1SWxt7DSdQuXjSUddko?cluster=devnet
- Транзакция `initialize_vault`: https://explorer.solana.com/tx/3fLXmccP1TsMq5SeFfqCHwiTGewDw4hbGH2jbmE1VdyVco7KBKrDtf9AGJpsmsGgczG7qZ2oQABPTh5NdUUh4xHN?cluster=devnet
- Транзакция `create_user_card` (A): https://explorer.solana.com/tx/55N7CSy9JxtateqxJbVUMp7Xsh2QtW4prMKTSUrTD1bwa9fPjNv2mUJe72Z4zAiaWdT9Kr1sAVE1WPiqnHeAV7jP?cluster=devnet
- Транзакция `create_user_card` (B): https://explorer.solana.com/tx/5Js53CtGUoP7tJvcqMZxXqRiWDSeNWa9mM55QoAHxtibp3hCYqKmkq3LTDdUoPskSnXUqzEvge3qiiQTG6ferzek?cluster=devnet

### Тесты

`yarn test` на devnet: 6 passing.

- vault создаётся;
- у каждого пользователя своя карточка;
- вторая карточка для того же пользователя — ошибка;
- карточка закрывается, рента возвращается;
- не админ не может поставить паузу;
- при паузе карточку создать нельзя, после снятия паузы можно.

### Проверьте себя

**Почему share-токен выпускает программа, а не администратор?**
Mint authority share-токена — PDA VaultState, а не кошелёк админа. Если бы токены мог печатать админ, он выпустил бы себе share-токены и забрал чужие деньги. Программа печатает их только в коде депозита, по правилам.

**Что такое PDA и почему у неё нет приватного ключа?**
PDA — адрес, который считается из seeds и ID программы. Его специально выбирают так, чтобы он не лежал на кривой Ed25519, поэтому подходящего приватного ключа не существует. Подписать за такой адрес может только программа, которой он принадлежит.

**Как найти карточку конкретного пользователя?**
Посчитать адрес по seeds `["user_card", vault_state, user]`. Хранить список пользователей не нужно: адрес карточки всегда можно вычислить заново.

---
## Неделя 9. Депозит и выпуск share-токенов

### Что сделано

Добавила инструкцию `deposit`, которая позволяет пользователю
вносить SPL-токены в vault и получать share-токены пропорционально
своей доле.

Через CPI Transfer токены переводятся в хранилище, а через
CPI MintTo программа выпускает share-токены. После депозита
обновляются данные VaultState и UserCard.

Функционал восьмой недели сохранён.

### Схема депозита

```
User Token Account
    ├── 99% ──► Vault Token Account
    └── 1%  ──► Fee Wallet

VaultState (PDA)
    ├── MintTo ──► User Share Account
    ├── обновляет total_tokens и total_shares
    └── обновляет deposited и shares в UserCard
```

### Изменения в аккаунтах

| Аккаунт | Новые поля | Назначение |
|---|---|---|
| VaultState | total_tokens, total_shares | Учёт токенов и выпущенных shares |
| VaultState | fee_wallet | Адрес аккаунта для комиссии |
| UserCard | deposited, shares | Учёт чистых депозитов и начисленных shares |
| Fee Wallet | PDA: `["fee_wallet", token_mint]` | Хранение комиссии |

### Инструкции

| Инструкция | Кто вызывает | Что делает |
|---|---|---|
| `initialize_vault` | админ | Дополнительно создаёт Fee Wallet |
| `deposit(amount)` | пользователь | Переводит токены, удерживает комиссию и выпускает shares |
| `close_user_card` | владелец карточки | Закрывает только пустую карточку |
| `set_paused(bool)` | админ | Приостанавливает создание карточек и депозиты |

### Формула расчёта shares

Для первого вкладчика:

```
shares = net_amount
```

Для последующих вкладчиков:

```
shares = net_amount * total_shares / total_tokens
```

Где `net_amount` — сумма после вычета комиссии,
а `total_shares` и `total_tokens` — значения до депозита.

Для защиты от арифметического переполнения используется
`u128` и checked-операции.

### Мои доработки к заданию

- Комиссия 1%: переводится в отдельный Fee Wallet.
- Минимальный депозит: 1 токен (1 000 000 минимальных единиц).
- Пауза: администратор может приостановить депозиты.
- Тестирование трёх пользователей с разными суммами.
- Защита от закрытия непустой карточки пользователя.
- Проверка принадлежности и соответствия токен-аккаунтов.

### Ссылки в Explorer (devnet)

- [Программа](https://explorer.solana.com/address/GUCvUxSVPPYudrxDT3RLf3ESEwmiFDJ273iwqoNm1YV2?cluster=devnet)
- [VaultState](https://explorer.solana.com/address/A6hEYge4rCYyLKR2khxJpwbw2iV1KJZqwdXdn8h4XWwW?cluster=devnet)
- [Token Mint](https://explorer.solana.com/address/DKxHZsRzhc8wSYaDdi28P2rgXL2mFpKdQciLvhggYtL9?cluster=devnet)
- [Share Mint](https://explorer.solana.com/address/2JbUZbNPjZY7za8vouEwvE4QGKC6EPc6DE9qUm2zx7Fr?cluster=devnet)
- [Fee Wallet](https://explorer.solana.com/address/2LaP4wNh5UNkWxDru8hwiVKkJXnANxVwkPhVY3mrTJ7F?cluster=devnet)
- [Обновление программы](https://explorer.solana.com/tx/3na2ncVwNx8F3bz8dxPMvBg2EQrLt3xCQZCGazspytqpxcFmkfjC8G2PA3QYwTGEEQbErWHLyANGzE3KiUn8VXWL?cluster=devnet)
- [Initialize Vault](https://explorer.solana.com/tx/22M6ZXJnQbT4g7LXeBNAp5C2G67WNy2chKf3C2u7U6vSYA5t3fKLzFNB2i85S1qBPPNBT1BCNv3WTUueNiJdm9Qu?cluster=devnet)
- [Deposit A](https://explorer.solana.com/tx/XHpD68eQSX4g9KdkUojxFsEdHVd75ZuCFdpm4RGD8EYbX26t1eRNRRboGQVib8T4mxPtsFA9aEtEHF12X1KsSCG?cluster=devnet)
- [Deposit B](https://explorer.solana.com/tx/2ZCHt1KhtpzgNCifeb1a136CaoY6ugU7CXxNbE6u898uvMHqrm34EEoo5gaZEcczVZv7CdnyyCXJe55qUqysvEnP?cluster=devnet)
- [Deposit C](https://explorer.solana.com/tx/4MjHm8q7Q89vZDHQ9FPVRDoBnheK9GDJkTkiDP2K6LhgzAMqvVaa5gFrEF2hazMxt5y5C6gg7nkBqJJRSFg3hS5?cluster=devnet)

### Тесты

- Localnet: 19 passing (13s).
- Devnet: 19 passing (53s).

Результаты первых трёх депозитов:

| Пользователь | Депозит | Комиссия | Shares | Доля |
|---|---:|---:|---:|---:|
| A | 100 | 1 | 99 | 28,57% |
| B | 50 | 0,5 | 49,5 | 14,29% |
| C | 200 | 2 | 198 | 57,14% |
| Итого | 350 | 3,5 | 346,5 | 100% |

Проверено:

- токены переводятся в vault;
- shares начисляются пропорционально;
- комиссия поступает в Fee Wallet;
- депозит без карточки запрещён;
- нулевой депозит запрещён;
- депозит меньше одного токена запрещён;
- при паузе депозит невозможен;
- при изменении баланса vault shares рассчитываются корректно.

### Проверьте себя

**Почему Transfer подписывает пользователь, а MintTo — PDA?**

Пользователь владеет своим токен-аккаунтом, а VaultState PDA
является mint authority для share-токенов.

**Почему нельзя всегда выпускать shares в соотношении 1:1?**

Баланс vault может изменяться независимо от количества shares.
Пропорциональный расчёт учитывает текущую стоимость доли.

**Зачем нужен Fee Wallet?**

Для отдельного хранения комиссии, которая не учитывается
при начислении shares.

---
## Неделя 10 — CPI и вывод из Vault (Withdraw & Burn Shares)

### Что сделано

- Реализована инструкция `withdraw`.
- Пропорциональный расчёт количества возвращаемых токенов.
- Сжигание share-токенов через CPI `Burn`.
- Перевод токенов из Vault через CPI `Transfer` с подписью PDA.
- Обновление `VaultState` и `UserCard`.
- Проверка суммы вывода, баланса shares и состояния Vault.

### Формула вывода

`tokens_out = shares_amount × total_tokens / total_shares`

Для промежуточных вычислений используется `u128` с проверкой переполнения.

Пример из тестирования:

| Показатель | До вывода | После вывода |
|---|---:|---:|
| Total tokens | 792 | 692 |
| Total shares | 396 | 346 |

Пользователь A сжигает 50 shares и получает 100 токенов:

`50 × 792 / 396 = 100 tokens`

Перед выводом в тесте был сделан прямой перевод 346,5 токенов в vault (без депозита), поэтому соотношение стало 2 токена на 1 share. Затем A внесла 100 токенов (+49,5 shares), итого 792 токена / 396 shares.

### Схема операции

```text
User Share Account
        |
        | CPI Burn (User signer)
        v
     Share Mint

Vault Token Account
        |
        | CPI Transfer (PDA signer)
        v
User Token Account
```

### Инструкции

| Инструкция | Назначение |
|---|---|
| `withdraw` | Частичный или полный вывод по количеству shares |
| `withdraw_all` | Вывод всех shares пользователя |
| `close_user_card` | Закрытие пустой карточки и возврат rent |

### CPI (Cross-Program Invocation)

CPI — механизм вызова одной программы Solana из другой.

При выводе используются две операции SPL Token Program:

- `Burn` — сжигание share-токенов с подписью пользователя.
- `Transfer` — перевод токенов из Vault с авторизацией PDA через `CpiContext::new_with_signer`.

### Мои доработки

- Реализован `withdraw_all`.
- Закрытие UserCard после полного вывода с возвратом rent.
- Запрет вывода при активной паузе.
- Проверка фактического баланса Vault и supply share-токенов.
- Сохранение комиссии 1% при депозите.
- Вывод без дополнительной комиссии.
- Дополнительные проверки безопасности аккаунтов.

### Solana Explorer (Devnet)

**Аккаунты:**

- [Program ID](https://explorer.solana.com/address/GUCvUxSVPPYudrxDT3RLf3ESEwmiFDJ273iwqoNm1YV2?cluster=devnet)
- [Vault](https://explorer.solana.com/address/3CUgSCVN4UEwUExfrJ7Yz8sSKSZr4k8Ad7jHLKznhiXQ?cluster=devnet)
- [Token Mint](https://explorer.solana.com/address/FSHWs51onNvKW62GpKKXsoWrHtSfBLaENe95XhrA9556?cluster=devnet)
- [Share Mint](https://explorer.solana.com/address/HkjBVw8D6R5MjmFdVqcPvMpgcHZDQ6MoDKqLrdGXSTQ3?cluster=devnet)
- [Fee Wallet](https://explorer.solana.com/address/3XK3QB6ZYYo5o6mSD3f4Eq969eoTFdjMr9Yxk3Gbrazg?cluster=devnet)

**Транзакции:**

- [Initialize Vault](https://explorer.solana.com/tx/6TYziVpAkUa4npPWXC7p9dyp7ixPrH7AC3ycHHi2mgMhkoePnm3YJn9zoRL88WwMhuVeZfwTGjhFKfx6mgCioog?cluster=devnet)
- [Deposit A](https://explorer.solana.com/tx/5mSDosyPmoKicQLrRSejWgPJEnVaQJRyYtKmbNzQgeX33wDSCuxvg2GiN9Gg8PTCiMadnFetuQNCAe3DBgqYYfU4?cluster=devnet)
- [Deposit B](https://explorer.solana.com/tx/3msTdDeFMGtTWAHgZT3GPVsUDz1RGsJasmmdXZ6AMuLVQfAzPTumTYDPfVSxCgLx8BZg3ii1AwBMZ3cYNuDDF2JY?cluster=devnet)
- [Deposit C](https://explorer.solana.com/tx/462D3p2LSyVFDcrioUt72kp8zG6N65aY4xsTSWcUQ7mEMNxwRcBvUjvb9WNdmkwyhiNLJTHUTw4McYhGPZNiqKBJ?cluster=devnet)
- [Withdraw A — 50 shares → 100 tokens](https://explorer.solana.com/tx/33gd6DTAXEHRgyPGV38UmDwZTqoHD888kQdHotJn4d7g4VSbyWXw4E93jnoMfyWHm5iYro3jt1x5rgTtY3xNoJtr?cluster=devnet)
- [Withdraw All B — 49.5 shares → 99 tokens](https://explorer.solana.com/tx/31MbamHMG3X7DZYXqwcoMr18H137M8QcW71V64jzWW8qqExNJ16eL4HUiWgNRtg8jcbEEnDXPAbfeUPuRwMYxJco?cluster=devnet)

**Inner Instructions (транзакция Withdraw A):**

Моя программа (`GUCvUxSVPPYudrxDT3RLf3ESEwmiFDJ273iwqoNm1YV2`) в Explorer отображается как Unknown Program,
но внутри неё видны два вызова Token Program:

| № | CPI | Что делает | Кто подписывает |
|---|-----|-----------|-----------------|
| 1.1 | Token: Burn | Сжигает 50 share-токенов (50000000) с аккаунта пользователя, mint: Share Mint `HkjBVw8D6R5MjmFdVqcPvMpgcHZDQ6MoDKqLrdGXSTQ3` | Пользователь (Signer) |
| 1.2 | Token Program: Transfer | Переводит 100 токенов (100,000,000) из хранилища vault на токен-аккаунт пользователя, token: `FSHWs51onNvKW62GpKKXsoWrHtSfBLaENe95XhrA9556` | PDA VaultState (`3CUgSCVN4UEwUExfrJ7Yz8sSKSZr4k8Ad7jHLKznhiXQ`) |

Порядок: сначала сжигаются shares, потом переводятся токены.

В Transfer authority это адрес Vault (PDA). Explorer не помечает его как Signer,
потому что у PDA нет ключа: подпись ставит моя программа через
`CpiContext::new_with_signer` (seeds + bump). Единственный подписант
инструкции это пользователь, и он подписывает только Burn.

### Тесты

Добавлено 9 новых тестов:

- [x] Частичный вывод.
- [x] Запрет нулевого вывода.
- [x] Недостаточно shares.
- [x] Запрет вывода при паузе.
- [x] Полный вывод через `withdraw_all`.
- [x] Закрытие UserCard и возврат rent.
- [x] Запрет вывода без карточки.
- [x] Полное опустошение Vault и сохранение комиссии.
- [x] Запрет вывода из пустого Vault.

**Результаты:**

```text
Localnet: 28 passing (16s)
Devnet:   28 passing (1m)
Deploy:   success
```

### Проверьте себя

**1. Что такое CPI и какие CPI используются при выводе?**

Cross-Program Invocation — вызов одной программы Solana из другой. При выводе используются `Burn` для сжигания shares и `Transfer` для возврата токенов пользователю.

**2. Кто подписывает CPI при выводе?**

Операцию `Burn` подписывает пользователь, которому принадлежат shares. Для операции `Transfer` используется авторизация PDA VaultState через seeds и bump.

**3. Почему администратор не может просто забрать токены из Vault?**

Токен-аккаунт Vault контролируется PDA, а не администратором. В текущей реализации вывод возможен только через предусмотренную контрактом инструкцию со сжиганием shares и проверкой аккаунтов.

---
## Неделя 11. Свои токены и CLMM-пул на Raydium (devnet)

### Что сделано

Создала два тестовых токена (по 6 знаков, заминтила себе по 1 000 000), создала CLMM-пул TOKEN_A / TOKEN_B на Raydium devnet и вручную открыла одну позицию. Контракт vault на этой неделе не менялся: всё делается скриптами в `scripts/`.

- `scripts/create-clmm-pool.ts` (`yarn create-pool`): токены и пул.
- `scripts/open-clmm-position.ts` (`yarn open-position`): позиция в диапазоне вокруг цены.
- `scripts/fill-position-addresses.ts`: достаёт адреса NFT и позиции из транзакции.

### Адреса (devnet)

| Что | Адрес |
|-----|-------|
| TOKEN_A | `AriRW57QNNSHEiqoCaiCZ78UUTwstrfDXBCf3iTE2YpZ` ([Explorer](https://explorer.solana.com/address/AriRW57QNNSHEiqoCaiCZ78UUTwstrfDXBCf3iTE2YpZ?cluster=devnet)) |
| TOKEN_B | `G1Pn2x7iRkjG2ok9BW1m4tc26e6fN4Bueen97gbPG7jU` ([Explorer](https://explorer.solana.com/address/G1Pn2x7iRkjG2ok9BW1m4tc26e6fN4Bueen97gbPG7jU?cluster=devnet)) |
| Пул | `3NQjUXCDL1j5tKMhpWv3yHpLU3xvN6aLRhWijngQienk` ([Explorer](https://explorer.solana.com/address/3NQjUXCDL1j5tKMhpWv3yHpLU3xvN6aLRhWijngQienk?cluster=devnet)) |
| Конфиг комиссий | `CD4aJtX11cqTCAc83nxSPkkh5JW2yjD6uwHeovjqQ1qu` (шаг тика 60, комиссия 0.25%) |
| NFT позиции | `DHLLmk19eSCA4RPfEenA1W2yojUfPYuYu7d4RzgFN6Tm` ([Explorer](https://explorer.solana.com/address/DHLLmk19eSCA4RPfEenA1W2yojUfPYuYu7d4RzgFN6Tm?cluster=devnet)) |
| Аккаунт позиции | `GV1kj8cRiS3aVoRu5T7mDhyFmZr7nBPcTX5gnzNGdgcW` ([Explorer](https://explorer.solana.com/address/GV1kj8cRiS3aVoRu5T7mDhyFmZr7nBPcTX5gnzNGdgcW?cluster=devnet)) |
| Tx создания пула | `4MFdgBtgiQ86oijniKvLyHjEcsVzf9KTmAzgmLfPsqi54qmAbAqAdtZTWT2Gqk1LoGSKBRpnNe2ST4a6dQqgLd4V` [Explorer](https://explorer.solana.com/tx/4MFdgBtgiQ86oijniKvLyHjEcsVzf9KTmAzgmLfPsqi54qmAbAqAdtZTWT2Gqk1LoGSKBRpnNe2ST4a6dQqgLd4V?cluster=devnet) |
| Tx открытия позиции | `5x2SCYvauwMj9GzbRA3xM8RPSJqXfhe3FVfEUavQatwruP1bTpcZ6fGWnbk7iYYcJQcdq8wHC5CXpneReV9howKh` [Explorer](https://explorer.solana.com/tx/5x2SCYvauwMj9GzbRA3xM8RPSJqXfhe3FVfEUavQatwruP1bTpcZ6fGWnbk7iYYcJQcdq8wHC5CXpneReV9howKh?cluster=devnet) |

### Цена и диапазон

- Текущая цена пула: **1** (1 TOKEN_A = 1 TOKEN_B).
- Диапазон позиции: тики от **-6960 до 6960**, то есть цены примерно от **0.4986 до 2.0056** (вниз и вверх в 2 раза от текущей цены).
- В позицию вложено 10 000 TOKEN_A и около 10 000 TOKEN_B (максимум 10 067 с запасом на проскальзывание 1%).

**Почему такой диапазон.** Он симметричный и широкий: на тестовом пуле цена почти не двигается, и позиция долго останется внутри диапазона, то есть будет работать на неделях 12-13 при обменах. Узкий диапазон давал бы больше комиссий, но цена чаще выходила бы за него, и позицию пришлось бы переставлять. Границы кратны шагу тика 60.

### Проверьте себя

**Чем концентрированная ликвидность отличается от простого пула?** В простом пуле ликвидность распределена по всем ценам, а в CLMM я сама выбираю диапазон, и деньги работают только пока цена внутри него. Комиссий с тех же денег больше.

**Что происходит с позицией, когда цена выходит за диапазон?** Позиция перестаёт участвовать в обменах и не зарабатывает комиссии, пока цена не вернётся или я не переставлю диапазон. Вся ликвидность при этом лежит в одном из двух токенов.

**Почему узкий диапазон зарабатывает больше, но требует больше внимания?** Ликвидность сконцентрирована около цены, поэтому с каждого обмена приходится больше комиссий, но цена выходит из такого диапазона чаще.

---
## Неделя 12. Swap через Raydium

### Что сделано

- Добавлено второе хранилище vault для TOKEN_B (`add_pair_token`).
- Инструкция `swap` (только админ): vault отдаёт TOKEN_A в CLMM-пул Raydium и получает TOKEN_B. Это CPI в Raydium, подписывает PDA VaultState.
- Защита `min_amount_out`: если пул отдаёт меньше, транзакция откатывается.

Тесты проверяют: swap не админом, пул другой пары, перепутанные хранилища, отклонение по slippage, успешный обмен.

### Результаты (пул недели 11)

| Показатель | Значение |
|---|---|
| Пул | `3NQjUXCDL1j5tKMhpWv3yHpLU3xvN6aLRhWijngQienk` |
| Vault | `87A2SoyMKeWYFeT7FMJasqiuRE3Ag2CNBZQbL1y7bVf1` |
| Обмен | 300 TOKEN_A → TOKEN_B, slippage 5% |
| min_amount_out | 283,042871 TOKEN_B |
| Получено vault | 297,939865 TOKEN_B |
| Цена пула до → после | 1 → 0,991263 |
| Успешный swap | [Explorer](https://explorer.solana.com/tx/MQZtHX6LDZkgzdZyLy5aLD7ZtSkokU8Z9rGWhBM4jAUpbDFPTXfA7VbxVq6EjJ1pGVnmcwpth9FNLLNP9SdHq9P?cluster=devnet) |
| Swap, отклонённый из-за slippage | [Explorer](https://explorer.solana.com/tx/4R7MEgBTGFf34u75me4sywcqQHadmg8DEK9BdNLFECrCzgBQmNt2dQM2fvXmwu86vLwLe43qqpMbeQZhbAHKdEF?cluster=devnet). Ошибка `TooLittleOutputReceived` (код 6018) |

**Про slippage и прогон.** В задании пример 1%, я взяла 5%: пул недели 11 мелкий, и цена заметно сдвигается на обменах. Тест прошёл все 24 проверки одним прогоном на этом пуле. Повторный запуск требует нового TOKEN_A, потому что vault создаётся один раз.

### Проверьте себя

**Что такое slippage и как от него защищаются?** Это разница между ожидаемой ценой и ценой, по которой обмен прошёл. Защита: задаётся минимум на выходе, и если пул отдаёт меньше, обмен отменяется.

**Почему цена сдвигается сильнее, если около текущей цены мало ликвидности?** Обмен «проходит» по тикам, и на каждом тике он сдвигает цену. Если ликвидности мало, нужной суммы хватает на меньший путь по тикам, и цена уходит дальше.

**Почему обмен подписывает программа, а не администратор?** Токены лежат на аккаунтах PDA, и ими может распоряжаться только программа. Администратор запускает обмен, но подписывает его vault.

---
## Неделя 13. Позиция в CLMM-пуле

### Что сделано

- Инструкции, которые вызывает администратор: `open_position`, `collect_fees`, `close_position`, `sync_vault`.
- NFT позиции принадлежит vault, а не кошельку.
- Пока деньги в пуле, `deposit` и `withdraw` закрыты (`in_market`). После закрытия позиции и возврата всего в TOKEN_A вызывается `sync_vault`.
- Рента закрытых аккаунтов позиции возвращается админу.

### Результаты (тот же прогон, что и неделя 12, пул недели 11)

| Показатель | Значение |
|---|---|
| Диапазон цен | 0,8–1,25 (тики -2280 … 2280) |
| В позицию вложено | 200 TOKEN_A и 184,348457 TOKEN_B |
| NFT позиции | `5rY6Y2ZJ8XKYFTxD5747wezHR2EaBLGBBVebbhwAp7tj` |
| Аккаунт позиции | `8PMx9tUAZTWDHhEEfFUKsFGm4tMYDPvc5MkRUrhA8wh1` |
| Открытие позиции | [Explorer](https://explorer.solana.com/tx/tfRpfAdEzs9XX5rwayDnw3NiaGswVPsefF7cPrg7aKVLGQVXKbkqCqdcfb2TxZraNGnEEqMQyEFrMy8cVqHgqp5?cluster=devnet) |
| Сбор комиссий | [Explorer](https://explorer.solana.com/tx/4zMRhVgvwrijy84NivWwBHuZ5re9s3LXJv851Vukh2LrfGaGabxYaDxBdG9FBUBS2PJnE1gwaEEMY3sRDQvMcxb8?cluster=devnet) |
| Комиссии, заработанные за торговлю | 0,053632 TOKEN_A и 0,053632 TOKEN_B |
| Закрытие позиции | [Explorer](https://explorer.solana.com/tx/vncc4wqCagprPrK49qB1gymU2nheUAja7xtwyH1BEdHrjAGKbQottVgxsbMAPCSD3VfygHupZdMpxHT33EGbbFo?cluster=devnet) |
| Вернулось в vault | 199,418446 TOKEN_A и 184,925116 TOKEN_B |
| Итог `total_tokens` | 990 → 988,412182 |

**Почему такой диапазон.** Он от 0,8 до 1,25 (примерно -20% и +25% от текущей цены). Диапазон уже, чем у недели 11: комиссий с той же ликвидности больше, но цена чаще из него выходит, и позицию приходится переставлять.

**Почему итог меньше старта.** Комиссия обменов vault (0,25%) оказалась больше, чем позиция заработала комиссий. Так в DeFi появляются и прибыль, и убыток.

### Проверьте себя

**Почему соотношение двух токенов в позиции зависит от того, где текущая цена внутри диапазона?** Пока цена внутри диапазона, позиция держит оба токена в пропорции, которая зависит от цены. Ближе к нижней границе в позиции больше TOKEN_A, ближе к верхней, больше TOKEN_B.

**Что будет с позицией, если цена уйдёт выше верхней границы?** Позиция целиком переходит в TOKEN_B, перестаёт зарабатывать комиссии, пока цена не вернётся или позицию не переставят.

**Зачем нужна ребалансировка и кто её делает?** Чтобы вернуть позицию в рабочий диапазон после ухода цены. Её делает администратор: закрывает позицию и открывает новую вокруг новой цены.

---
## Неделя 14. Веб-интерфейс и административная панель

### Что сделано

Сайт в папке `app/` (Vite + React): обычный пользователь работает с vault без терминала, администратор работает с vault через отдельную административную панель.

**Пользователь:**
- подключает кошелёк Phantom (Testnet, Solana Devnet);
- создаёт карточку, вносит TOKEN_A и видит, сколько shares получит;
- выводит shares и видит, сколько TOKEN_A получит;
- видит свои SOL, TOKEN_A, shares и долю в vault;
- пока деньги vault в рынке (`in_market`), внесение и вывод выключены с объяснением.

**Админ** (виден только для кошелька админа):
- обмен TOKEN_A → TOKEN_B;
- «Обменять B → A и sync_vault» одной транзакцией;
- открыть позицию в диапазоне 0.8–1.25, собрать комиссии, закрыть позицию;
- `sync_vault` отдельной кнопкой.

Контракт на этой неделе не менялся. Сайт использует те же PDA и формулы, что контракт, а суммы считаются в `bigint` без float.

### Редизайн интерфейса

Интерфейс переработан в формате адаптивной панели управления с тёмной темой. Для навигации используется React Router DOM, для иконок — Lucide React.

| Страница | Назначение |
|---|---|
| Overview | Общие показатели vault, количество токенов и shares, стоимость доли, состояние CLMM |
| My Account | Балансы пользователя, карточка и формы внесения и вывода тестовых токенов |
| Admin Panel | Отдельная панель администратора |
| Transactions | История операций текущей сессии, статусы и ссылки на Explorer |
| About & Team | Информация о проекте и участниках команды |

### Дополнительные улучшения

- Боковое меню с иконками, выделением активной страницы и динамическими заголовками.
- Карточка Liquidity Position: состояние vault, наличие пары и открытой позиции.
- Чтение цены учебного пула Raydium из Devnet.
- Визуализация нижней и верхней границ открытой позиции и индикатор нахождения цены внутри диапазона.
- Ручное обновление данных и автоматическое обновление vault каждые 60 секунд.
- Обработка ошибок RPC, включая ограничение запросов HTTP 429.
- Адаптивные стили для разных размеров экрана.

### Технологии фронтенда

React, TypeScript, Vite, React Router DOM, Lucide React, Anchor, Solana Web3.js, Raydium SDK V2 и CSS.

### Адреса (devnet)

| Что | Адрес |
|-----|-------|
| Программа | `GUCvUxSVPPYudrxDT3RLf3ESEwmiFDJ273iwqoNm1YV2` |
| Vault | `87A2SoyMKeWYFeT7FMJasqiuRE3Ag2CNBZQbL1y7bVf1` ([Explorer](https://explorer.solana.com/address/87A2SoyMKeWYFeT7FMJasqiuRE3Ag2CNBZQbL1y7bVf1?cluster=devnet)) |
| TOKEN_A | `AriRW57QNNSHEiqoCaiCZ78UUTwstrfDXBCf3iTE2YpZ` |
| TOKEN_B | `G1Pn2x7iRkjG2ok9BW1m4tc26e6fN4Bueen97gbPG7jU` |
| Пул недели 11 | `3NQjUXCDL1j5tKMhpWv3yHpLU3xvN6aLRhWijngQienk` |
| Админ | `AwXikcC9QMGK853MeWdtQerHfVvxPYq92eeMVdXGdyE2` |

### Как запустить

```
cd app
yarn install
yarn dev        # http://localhost:5173
```

В Phantom: Settings → Testnet Mode → Solana Devnet. Тестовые токены пользователю выдаёт админ командой `yarn faucet <адрес>` из корня проекта.

### Сборка и тестирование после редизайна

```bash
cd app
yarn build
yarn test
```

- Production-сборка успешно выполнена.
- При первом запуске после редизайна пройдено 26 из 27 тестов. Один тест ожидал старый русский текст ошибки RPC; ожидаемое сообщение обновлено. Результат повторного запуска необходимо подтвердить.
- Предупреждение Vite о размере JavaScript-сборки не препятствует сборке.

### Ограничения

- Проект предназначен исключительно для учебной сети Solana Devnet и тестовых токенов.
- История операций ограничена текущей сессией.
- Публичный RPC может ограничивать частоту запросов.
- Отдельная проверка отображения фактического диапазона CLMM и истории операций после редизайна ещё не подтверждена.

### Что проверено на сайте до редизайна

- карточка создана, внесение 100 TOKEN_A: 99 shares, цена 1,100526
- вывод 40 shares: на кошелёк получено 44,02 TOKEN_A
- ввод больше остатка: кнопка выключена
- второй пользователь внёс 50 TOKEN_A: всего 103,98 shares, доли пересчитались
- обмен 2 TOKEN_A → TOKEN_B (админ): режим «Деньги в рынке», внесение и вывод выключены
- открыта позиция (админ)
- собраны комиссии (админ)
- позиция закрыта, всё вернулось в vault (админ)
- «Обменять B → A и sync_vault» (админ): режим «Обычный», TOKEN_B 0, цена 1 share 1,100334
