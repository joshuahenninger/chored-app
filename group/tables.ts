/** Adds the columns that a table from an older version doesn't have yet. */
export function addColumns(sql: SqlStorage, table: string, columns: Record<string, string>): void {
	const existing = sql.exec<{ name: string }>('SELECT name FROM pragma_table_info(?)', table).toArray();
	for (const [name, type] of Object.entries(columns)) {
		if (!existing.some((column) => column.name === name)) sql.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
	}
}
