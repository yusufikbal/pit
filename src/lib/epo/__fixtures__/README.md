# OPS test fixtures

Real EPO OPS v3.2 responses (Register and published-data full text), used only by unit tests to verify the XML parser
against the actual response structure (namespace prefixes `ns2:`/`ns3:`, history blocks, etc.).

Source: https://github.com/patent-dev/epo-ops/tree/main/testdata
(MIT License, Copyright (c) 2025 Funktionslust GmbH, Wolfgang Stark, patent.dev).
The bibliographic data itself originates from the European Patent Register (EPO).

| File | Patent | Content |
|---|---|---|
| register-biblio-ep2771468.xml | EP2771468 | biblio — opposed (multiple opponents), OD revocation, appeal T0844/18 dismissed, revoked |
| register-biblio-ep4303979.xml | EP4303979 | biblio — no opposition filed within time limit |
| register-biblio-ep4306318.xml | EP4306318 | biblio — application, not granted |
| register-events.xml | EP2400812 | biblio + events — no opposition filed |
| register-procedural-steps.xml | EP2400812 | biblio + procedural steps |
| claims-ep2400812-a1.xml | EP2400812 A1 | published-data full text — claims (EN), 15 claims |
| image-inquiry-ep2400812-a1.xml | EP2400812 | published-data images inquiry — full document pages and sections (A1, B1) |
| page-g4.tif | — | Synthetic bi-level CCITT G4 TIFF (generated for PIT tests, not EPO data) |
| family-legal-ep2400812.xml | EP2400812 | family service with legal constituent — INPADOC family members and legal events |
