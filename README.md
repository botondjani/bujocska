# Bújócska a felső szinten

Bejárható 3D ház és bújócska a böngészőben, 2–8 telefonon.

A bújók tárggyá változnak, futnak, ugrálnak és zenélnek, a vadász szivacslövővel keresi őket. A nagyobb tárgy több találatot bír, a rossz tárgyra leadott lövés egy életbe kerül. A kisebb tárgyak odébb tolhatók, a szekrények nyithatók, kis tárgyként bele is lehet bújni. A bújók csalit hagyhatnak maguk után, a felbukkanó csillagokért pedig plusz élet jár.

Aki megnyitja a meghívó linket, a közös lobbiba kerül, és bárki elindíthatja a kört. A lobbiban állítható, hogy ki a vadász és ki a bújó, hogy a szerepek körönként cserélődjenek-e, és hogy bújócska (a vadász lő) vagy fogócska (a fogónak hozzá kell érnie a bújóhoz) legyen. Ha valakinek megszakad a kapcsolata vagy újratölti az oldalt, ugyanabban a szerepben folytatja. Egyedül is lehet gyakorolni, vadászként vagy bújóként. Érintéssel, billentyűzettel és egérrel, vagy kontrollerrel is irányítható.

A ház fájljai (`*.enc`) titkosítva vannak, a kulcs csak a meghívó linkben van. **A linket és a kulcsot ne tedd fel ide.**

Kód: `app.js` a ház, a mozgás és az irányítás, `game.js` a játék, `gun.js` a fegyverek, `pad.js` a kontroller, `net.js` a lobbi és a többjátékos mód. A telefonok közti üzeneteket a `relay.js` továbbítja, ez Cloudflare Workerként fut (`bujocska-szoba`).
