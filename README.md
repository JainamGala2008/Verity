# Verity

**Reviews you can only give after you've lived with something.**

Star ratings are written in the first week, when everything still feels new. They can't tell you whether the headphones crack at the hinge, whether you'll still go to the gym in month eight, or whether people would buy it again. Verity asks owners at **3 months, 1 year and 2 years**, and shows shoppers what actually happened:

> **76%** still use it · **1 in 15** had a major problem · **55%** would buy it again (119 owners, at 2 years)

![A product page: still-use, problem and buy-again figures at 2 years, with owners' notes beside them](docs/screenshot.png)

*The demo's owners and numbers are simulated, and the app says so beside every figure.*

## How it works

1. **Add what you own:** by hand, or found in your order emails. The emails are read in your browser and never uploaded.
2. **Answer four quick questions** when a checkpoint comes round: still use it? anything go wrong? buy it again at the price? what's it worth today? Answers can't be edited later.
3. **Shoppers see the outcome** for every product: who still uses it, what breaks and when, and who would buy it again. The browser extension shows the same on shop pages.

## Numbers without a two-year wait

A new site doesn't have to wait two years for its first figures. Most people already own things they bought one or two years ago, and they can answer for those today: something owned for over 3 months goes straight to the check-in it has reached (Verity asks only how it is now, not how it felt back then). Email import finds those past purchases in a few clicks. So the first 1-year and 2-year numbers come from what people already own, and new purchases add to them over time.

## Why the numbers can be trusted

- **No number from a handful of answers.** Below 15 owners the card says "too new to trust", and shows the previous model and the brand's record instead.
- **A range, not just a figure.** Each percentage comes with its 95% range. The share of owners who stopped answering is shown, with what the figures would be if every one of them had stopped using it.
- **Proof of purchase counts more.** Answers from owners without a receipt photo count half as much.
- **Hard to game.** One vote per owner, new accounts' answers only count after 3 days, at most 10 new accounts a day from one network, a receipt photo can verify only one account, no links or phone numbers in anything others read, and anything reported 3 times is hidden.
- **No names, and your data is yours.** Owners appear as "Owner, 1 year". You can download or delete everything at any time.

## Try it

You need [Node 22.13 or newer](https://nodejs.org). There's nothing else to install.

```
node server.js
```

Open http://localhost:4173. It starts with sample products and owners, so every screen has something on it. To sign in, enter any email: the 6-digit code appears on screen.

No Node? On GitHub, click **Code › Codespaces › Create codespace on main**. It starts and opens by itself.

## More

- [Every feature](docs/features.md): check-ins, the Two-Year Card, email import, notifications, posts, profiles, settings.
- [Running it](docs/running.md): sign-in, Codespaces, settings, and where the code lives.
- [Putting it online](docs/deploy.md): email, hosting, and the settings a live site needs.
- [The browser extension](extension/README.md)

`node --test` runs the tests.
