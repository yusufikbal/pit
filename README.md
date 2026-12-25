# INPI gazette index (data only)

Built by `scripts/inpi-gazette.py` (branch `main`) from INPI Brazil's official patent gazette,
Revista da Propriedade Industrial, section VI: <https://revistas.inpi.gov.br/rpi/>.
Refreshed weekly by `.github/workflows/inpi-gazette.yml`. Do not edit by hand.

- `meta.json`: issues read, with their dates
- `app/<year file>.json`: one application per line, with its dispatches `[issue, code, INPI's text]`
- `wo/<year>.json`: PCT publication → Brazilian applications
- `anvisa/registrations.json`: reference product and dosage-form codes of ANVISA's active registrations
  (first edition, 24.12.2026; the site refreshes its own copy)

Only pharmaceutical classes (A61K, A61P, A61M, A61J, A61L, C07, C12N, C12P) from issue 1878
(02.01.2007) on. The gazette itself is the legally valid publication.
