import database
import traceback

try:
    print("Testing connection...")
    conn = database.get_db_connection(use_app_db=True)
    cursor = conn.cursor()
    print("Connection OK.")
    
    print("Querying Trains count...")
    cursor.execute("SELECT COUNT(*) FROM Trains")
    print(f"Trains: {cursor.fetchone()[0]}")
    
    print("Querying Passengers count...")
    cursor.execute("SELECT COUNT(*) FROM Passengers")
    print(f"Passengers: {cursor.fetchone()[0]}")
    
    print("Querying Bookings count...")
    cursor.execute("SELECT COUNT(*) FROM Bookings")
    print(f"Bookings: {cursor.fetchone()[0]}")
    
    print("Querying Payments revenue...")
    cursor.execute("SELECT SUM(Amount) FROM Payments WHERE PaymentStatus = 'Paid'")
    print(f"Revenue: {cursor.fetchone()[0]}")
    
    print("Querying Available Seats...")
    cursor.execute("SELECT SUM(AvailableSeats) FROM Trains WHERE TrainStatus = 'Active'")
    print(f"Available Seats: {cursor.fetchone()[0]}")
    
    print("Querying Recent Bookings from vw_PassengerBookingDetails...")
    cursor.execute("SELECT TOP 5 BookingID, PassengerName, TrainName, SourceCity, DestinationCity, SeatsBooked, TotalFare, PaymentStatus, BookingDate FROM vw_PassengerBookingDetails ORDER BY BookingDate DESC")
    rows = cursor.fetchall()
    print(f"Recent bookings count: {len(rows)}")
    
    # Let's inspect rows
    for r in rows:
        print(r)
        
    print("All stats queries executed successfully in script!")
    
except Exception as e:
    print("ERROR:")
    traceback.print_exc()
