// Builds a fake macOS Contacts database (AddressBook-v22.abcddb) with the tables No Sabo reads,
// matching the fake numbers in make-fake-chatdb.ts.
//   npx tsx mac-sync/dev/make-fake-contacts.ts /tmp/contacts.abcddb
import { DatabaseSync } from "node:sqlite";
import { rmSync } from "node:fs";

const out = process.argv[2] ?? "/tmp/contacts.abcddb";
rmSync(out, { force: true });
const db = new DatabaseSync(out);
db.exec(`
  CREATE TABLE ZABCDRECORD (Z_PK INTEGER PRIMARY KEY, ZFIRSTNAME TEXT, ZLASTNAME TEXT, ZNICKNAME TEXT, ZORGANIZATION TEXT);
  CREATE TABLE ZABCDPHONENUMBER (Z_PK INTEGER PRIMARY KEY, ZOWNER INTEGER, ZFULLNUMBER TEXT);
  CREATE TABLE ZABCDEMAILADDRESS (Z_PK INTEGER PRIMARY KEY, ZOWNER INTEGER, ZADDRESS TEXT);
  INSERT INTO ZABCDRECORD VALUES (1, 'Mamá', NULL, NULL, NULL), (2, 'Sofía', 'Ramírez', NULL, NULL);
  INSERT INTO ZABCDPHONENUMBER VALUES (1, 1, '(949) 555-0142'), (2, 2, '+1 734-555-0199');
`);
console.log(`Wrote ${out}`);
