/** Adds the columns that a table from an older version doesn't have yet, and says whether there were any. */
export function addColumns(sql: SqlStorage, table: string, columns: Record<string, string>): boolean {
	const existing = sql.exec<{ name: string }>('SELECT name FROM pragma_table_info(?)', table).toArray();
	const missing = Object.entries(columns).filter(([name]) => !existing.some((column) => column.name === name));
	for (const [name, type] of missing) sql.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
	return missing.length > 0;
}
