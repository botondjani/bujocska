# Bújócska a felső szinten

Bejárható 3D ház és bújócska a böngészőben.

- **Bújócska:** a bújók tárggyá változnak, a keresőnek ki kell szúrnia, melyik nem oda való. Öt hiba után vége.
- **Fogócska:** a kereső szivacslövővel vadászik, a bújók futnak, ugrálnak, átváltoznak és zenélnek. A nagyobb tárgy több találatot bír.

A szekrények nyithatók, kis tárgyként bele is lehet bújni.

- **Külön telefonokon** (2–8 játékos): valaki szobát nyit, és elküldi a meghívó linket.
- Egyedül is játszható keresőként vagy bújóként, és egy telefont körbeadva is.

A ház fájljai (`*.enc`) titkosítva vannak, a kulcs csak a meghívó linkben van. **A linket és a kulcsot ne tedd fel ide.**

Kód: `app.js` a ház, a mozgás és az irányítás, `game.js` a játék, `gun.js` a fegyverek, `net.js` a többjátékos mód (WebRTC, [PeerJS](https://peerjs.com), MIT).
