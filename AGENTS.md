# IRF engineering instructions

- Read `docs/architecture.md`, `docs/technical-baseline.md`, and the relevant decisions before implementation.
- Every PR explicitly identifies its OpenSpec proposal and affected task IDs, partial/final delivery and expected verification evidence. Document and justify changes to requirements. Do not mark unexecuted tests as passed.
- Keep IRF Core independent of Yappio; use Yappio for hosting and MongoDB persistence. Keep Yoster optional. Do not introduce new infrastructure without a demonstrated need.
- Start with the Observe proposal. Do not add automatic merging, autonomous agent dispatch, cross-repository analysis or execution of PR code.
- Preserve full-diff access, disclose incomplete analysis, enforce only trusted deterministic policies and keep human approval authority separate from the model.
- Do not commit credentials, private package contents, private host configuration or raw source from reviewed repositories.
- Use feature branches and PRs. Keep code clean, test behaviour and avoid overengineering.
