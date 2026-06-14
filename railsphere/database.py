import pyodbc
import re
import os

# Discover working SQL Server instance
def get_connection_string(database="master"):
    instances = [
        r"localhost\SQLEXPRESS",
        r"localhost\SQLEXPRESS01",
        r".\SQLEXPRESS",
        r".\SQLEXPRESS01",
    ]
    
    # Check for available drivers
    drivers = pyodbc.drivers()
    driver = None
    for d in ["ODBC Driver 18 for SQL Server", "ODBC Driver 17 for SQL Server", "SQL Server"]:
        if d in drivers:
            driver = d
            break
            
    if not driver:
        raise Exception("No SQL Server ODBC drivers found on this system.")
        
    for inst in instances:
        try:
            # We add Encrypt=no to prevent certificate trust issues on local installations
            conn_str = f"DRIVER={{{driver}}};SERVER={inst};DATABASE={database};Trusted_Connection=yes;Encrypt=no;"
            conn = pyodbc.connect(conn_str, timeout=2)
            conn.close()
            return conn_str
        except Exception:
            continue
            
    # Fallback to localhost if check fails
    return f"DRIVER={{{driver}}};SERVER=localhost\\SQLEXPRESS;DATABASE={database};Trusted_Connection=yes;Encrypt=no;"

def get_db_connection(use_app_db=True):
    db_name = "RailsphereDB" if use_app_db else "master"
    conn_str = get_connection_string(db_name)
    # Configure connection to enable autocommit for database creation if needed
    conn = pyodbc.connect(conn_str)
    return conn

def execute_query(query, params=None, commit=True, fetch_all=False, fetch_one=False):
    conn = get_db_connection(use_app_db=True)
    cursor = conn.cursor()
    try:
        if params:
            cursor.execute(query, params)
        else:
            cursor.execute(query)
            
        result = None
        if fetch_all:
            result = cursor.fetchall()
        elif fetch_one:
            result = cursor.fetchone()
            
        if commit:
            conn.commit()
            
        return result
    except Exception as e:
        conn.rollback()
        raise e
    finally:
        cursor.close()
        conn.close()

def initialize_database():
    print("Initializing RailsphereDB...")
    
    # 1. Connect to master to run the drop/create database commands
    master_conn = get_db_connection(use_app_db=False)
    master_conn.autocommit = True
    cursor = master_conn.cursor()
    
    schema_path = os.path.join(os.path.dirname(__file__), "schema.sql")
    if not os.path.exists(schema_path):
        raise FileNotFoundError(f"schema.sql not found at {schema_path}")
        
    with open(schema_path, "r", encoding="utf-8") as f:
        sql_content = f.read()
        
    # Split queries by 'GO' (case insensitive, on its own line)
    statements = re.split(r'^\s*GO\s*$', sql_content, flags=re.MULTILINE | re.IGNORECASE)
    
    # Run the first set of statements (recreate database) on the master connection
    db_created = False
    for statement in statements:
        statement = statement.strip()
        if not statement:
            continue
            
        # If we are changing to USE RailsphereDB, we switch connections
        if "USE RailsphereDB" in statement or db_created:
            if not db_created:
                # We finished master operations, let's close and open RailsphereDB connection
                cursor.close()
                master_conn.close()
                
                # Wait a brief moment, then connect to the new RailsphereDB
                app_conn = get_db_connection(use_app_db=True)
                app_conn.autocommit = True
                cursor = app_conn.cursor()
                db_created = True
                
            # Run on app database connection
            if "USE RailsphereDB" in statement:
                continue
                
            try:
                cursor.execute(statement)
            except Exception as e:
                print(f"Error executing statement:\n{statement[:200]}...\nError: {e}")
                raise e
        else:
            try:
                cursor.execute(statement)
            except Exception as e:
                print(f"Error executing master statement:\n{statement[:200]}...\nError: {e}")
                raise e
                
    cursor.close()
    if db_created:
        app_conn.close()
    else:
        master_conn.close()
        
    print("Database RailsphereDB successfully created, tables structured, views, procedures, triggers loaded, and seeded.")

if __name__ == "__main__":
    initialize_database()
