import Database from "better-sqlite3";

import path from "path";
const dbPath = path.join("/data", "school_reserves.db");
const db = new Database(dbPath);

try {
  db.transaction(() => {
    db.prepare("DELETE FROM reservation_items").run();
    db.prepare("DELETE FROM reservations").run();
    db.prepare("DELETE FROM items").run();
    db.prepare("DELETE FROM users").run();
    
    const defaultItems = [
      { name: 'Laboratório de Informática 01', type: 'Espaço' },
      { name: 'Laboratório de Informática 02', type: 'Espaço' },
      { name: 'Auditório Principal', type: 'Espaço' },
      { name: 'Sala de Reuniões', type: 'Espaço' },
      { name: 'Projetor Epson X41', type: 'Equipamento' },
      { name: 'Projetor BenQ MH535', type: 'Equipamento' },
      { name: 'Notebook Dell Latitude', type: 'Equipamento' },
      { name: 'Notebook HP ProBook', type: 'Equipamento' },
      { name: 'Caixa de Som JBL EON', type: 'Equipamento' },
      { name: 'Microfone Sem Fio Shure', type: 'Equipamento' }
    ];
    
    const insertItem = db.prepare('INSERT INTO items (name, type) VALUES (?, ?)');
    for (const item of defaultItems) {
      insertItem.run(item.name, item.type);
    }
  })();
  console.log("Database reset successfully.");
} catch (error) {
  console.error("Error resetting database:", error);
  process.exit(1);
}
