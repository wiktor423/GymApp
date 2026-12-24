// Awaryjnie, gdy właściciel zapomni hasła:
//   docker exec sztanga node --disable-warning=ExperimentalWarning server/reset.ts <login>
import { createLink, listUsers } from './accounts.ts';

const u = listUsers().find((x) => x.login.toLowerCase() === process.argv[2]?.toLowerCase());
if (u) console.log(`/#/haslo/${createLink(u.id)}`);
else console.log('Loginy:', listUsers().map((x) => x.login).join(', ') || 'brak');
