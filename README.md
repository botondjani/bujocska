# Bújócska a felső szinten

Bejárható 3D ház és bújócska a böngészőben. A bújók tárggyá változnak, a keresőnek ki kell szúrnia, melyik nem oda való.

- **Külön telefonokon** (2–8 játékos): valaki szobát nyit, és elküldi a meghívó linket.
- Egyedül is játszható keresőként vagy bújóként, és egy telefont körbeadva is.

A ház fájljai (`*.enc`) titkosítva vannak, a kulcs csak a meghívó linkben van. **A linket és a kulcsot ne tedd fel ide.**

Kód: `app.js` a ház, a mozgás és az irányítás, `game.js` a játék, `net.js` a többjátékos mód (WebRTC, [PeerJS](https://peerjs.com), MIT).
