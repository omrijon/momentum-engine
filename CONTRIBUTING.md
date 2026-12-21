# Contributing

Bug reports, questions and pull requests are welcome.

## Set up

There is nothing to install. You need Node 18.11 or later.

```bash
git clone https://github.com/omrijon/momentum-engine.git
cd momentum-engine
npm test
```

## Reporting a bug

Open an issue with the smallest input that shows it, what you got and what you expected. Made-up prices are fine.

## Pull requests

- Add a test that fails without your change.
- Keep the engine free of dependencies and network calls. Users bring their own data.
- Missing data must stay missing. Do not fill it with a default value.
- If you change weights or scoring rules, include backtest results from before and after, even when they do not improve. Say how many variants you tried.
- Note anything users will see in `CHANGELOG.md`.
- Do not commit price data. Most sources do not allow redistribution, and `data/` is ignored for that reason.
