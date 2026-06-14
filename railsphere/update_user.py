import database

conn = database.get_db_connection(use_app_db=True)
cursor = conn.cursor()
cursor.execute("UPDATE Users SET FullName = 'Zayan Khan' WHERE Email = 'admin@railsphere.com'")
conn.commit()
print("Admin name updated to Zayan Khan successfully.")
cursor.close()
conn.close()
