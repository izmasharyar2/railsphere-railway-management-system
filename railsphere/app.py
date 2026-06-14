from flask import Flask, request, jsonify, render_template
import database
import pyodbc
from datetime import datetime, date

app = Flask(__name__, static_folder='static', template_folder='templates')

# Helper to convert pyodbc rows to dictionaries
def rows_to_dicts(cursor, rows):
    if not rows:
        return []
    columns = [col[0] for col in cursor.description]
    result = []
    for row in rows:
        row_dict = {}
        for i, val in enumerate(row):
            # Format datetime/date/decimal to JSON serializable formats
            if val is None:
                row_dict[columns[i]] = None
            elif isinstance(val, (datetime, date)):
                row_dict[columns[i]] = val.strftime('%Y-%m-%d %H:%M:%S' if isinstance(val, datetime) else '%Y-%m-%d')
            elif hasattr(val, 'isoformat'):
                row_dict[columns[i]] = val.isoformat()
            elif hasattr(val, 'to_eng_string'): # Decimals
                row_dict[columns[i]] = float(val)
            elif type(val).__name__ == 'Decimal':
                row_dict[columns[i]] = float(val)
            else:
                row_dict[columns[i]] = val
        result.append(row_dict)
    return result

# =========================================================================
# UI ROUTES
# =========================================================================

@app.route('/')
def index():
    return render_template('index.html')

# =========================================================================
# AUTHENTICATION API
# =========================================================================

@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.json
    email = data.get('email')
    password = data.get('password')
    
    if not email or not password:
        return jsonify({'error': 'Email and Password are required.'}), 400
        
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("SELECT UserID, FullName, Email, Role FROM Users WHERE Email = ? AND Password = ?", (email, password))
        row = cursor.fetchone()
        
        if row:
            user = {
                'UserID': row.UserID,
                'FullName': row.FullName,
                'Email': row.Email,
                'Role': row.Role
            }
            return jsonify({'success': True, 'user': user})
        else:
            return jsonify({'success': False, 'error': 'Invalid email or password.'}), 401
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.json
    full_name = data.get('full_name')
    email = data.get('email')
    password = data.get('password')
    role = data.get('role', 'Staff')
    
    if not full_name or not email or not password:
        return jsonify({'error': 'All fields are required.'}), 400
        
    try:
        # Check email duplicate
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("SELECT 1 FROM Users WHERE Email = ?", (email,))
        if cursor.fetchone():
            return jsonify({'error': 'Email already exists.'}), 400
            
        cursor.execute("INSERT INTO Users (FullName, Email, Password, Role) VALUES (?, ?, ?, ?)", 
                       (full_name, email, password, role))
        conn.commit()
        return jsonify({'success': True, 'message': 'User registered successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# =========================================================================
# DASHBOARD API
# =========================================================================

@app.route('/api/dashboard/stats', methods=['GET'])
def get_stats():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Total Trains
        cursor.execute("SELECT COUNT(*) FROM Trains")
        total_trains = cursor.fetchone()[0]
        
        # Total Passengers
        cursor.execute("SELECT COUNT(*) FROM Passengers")
        total_passengers = cursor.fetchone()[0]
        
        # Total Bookings
        cursor.execute("SELECT COUNT(*) FROM Bookings")
        total_bookings = cursor.fetchone()[0]
        
        # Revenue Generated
        cursor.execute("SELECT SUM(Amount) FROM Payments WHERE PaymentStatus = 'Paid'")
        revenue_sum = cursor.fetchone()[0]
        revenue = float(revenue_sum) if revenue_sum is not None else 0.0
        
        # Available Seats
        cursor.execute("SELECT SUM(AvailableSeats) FROM Trains WHERE TrainStatus = 'Active'")
        avail_sum = cursor.fetchone()[0]
        available_seats = int(avail_sum) if avail_sum is not None else 0

        # Pending Payments
        cursor.execute("SELECT COUNT(*) FROM Payments WHERE PaymentStatus = 'Pending'")
        pending_payments = cursor.fetchone()[0]

        # Popular Train (Subquery equivalent)
        cursor.execute("""
            SELECT TOP 1 t.TrainName 
            FROM Bookings b 
            INNER JOIN Trains t ON b.TrainID = t.TrainID 
            GROUP BY t.TrainName 
            ORDER BY COUNT(*) DESC
        """)
        pop_row = cursor.fetchone()
        popular_train = pop_row[0] if pop_row else "None"
        
        # Recent Bookings (using the View)
        cursor.execute("SELECT TOP 5 BookingID, PassengerName, TrainName, SourceCity, DestinationCity, SeatsBooked, TotalFare, PaymentStatus, BookingDate FROM vw_PassengerBookingDetails ORDER BY BookingDate DESC")
        recent_bookings = rows_to_dicts(cursor, cursor.fetchall())

        # Recent Payments
        cursor.execute("""
            SELECT TOP 5 p.PaymentID, p.BookingID, pas.PassengerName, p.Amount, p.PaymentStatus, p.PaymentDate 
            FROM Payments p
            INNER JOIN Bookings b ON p.BookingID = b.BookingID
            INNER JOIN Passengers pas ON b.PassengerID = pas.PassengerID
            ORDER BY p.PaymentID DESC
        """)
        recent_payments = rows_to_dicts(cursor, cursor.fetchall())

        # Live Train Status & Route Assignments
        cursor.execute("""
            SELECT t.TrainID, t.TrainName, t.TotalSeats, t.AvailableSeats, t.TrainStatus,
                   s1.City AS SourceCity, s2.City AS DestinationCity, r.Distance
            FROM Trains t
            LEFT JOIN Routes r ON t.TrainID = r.TrainID
            LEFT JOIN Stations s1 ON r.SourceStationID = s1.StationID
            LEFT JOIN Stations s2 ON r.DestinationStationID = s2.StationID
        """)
        trains_status = rows_to_dicts(cursor, cursor.fetchall())

        # Revenue Chart Data (aggregated by date for last 7 days)
        cursor.execute("""
            SELECT CAST(PaymentDate AS DATE) AS PaymentDate, SUM(Amount) AS DailyRevenue
            FROM Payments
            WHERE PaymentStatus = 'Paid'
            GROUP BY CAST(PaymentDate AS DATE)
            ORDER BY PaymentDate ASC
        """)
        revenue_chart = rows_to_dicts(cursor, cursor.fetchall())

        # Booking Trends Chart Data (last 7 days bookings count)
        cursor.execute("""
            SELECT CAST(BookingDate AS DATE) AS BookingDate, COUNT(*) AS DailyBookings
            FROM Bookings
            GROUP BY CAST(BookingDate AS DATE)
            ORDER BY BookingDate ASC
        """)
        booking_chart = rows_to_dicts(cursor, cursor.fetchall())

        # Booking Logs (Audit timeline)
        cursor.execute("SELECT TOP 5 LogID, BookingID, ActionType, LogDate, LogDetails FROM BookingLogs ORDER BY LogID DESC")
        booking_logs = rows_to_dicts(cursor, cursor.fetchall())
        
        return jsonify({
            'total_trains': total_trains,
            'total_passengers': total_passengers,
            'total_bookings': total_bookings,
            'revenue': revenue,
            'available_seats': available_seats,
            'pending_payments': pending_payments,
            'popular_train': popular_train,
            'recent_bookings': recent_bookings,
            'recent_payments': recent_payments,
            'trains_status': trains_status,
            'revenue_chart': revenue_chart,
            'booking_chart': booking_chart,
            'booking_logs': booking_logs
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# =========================================================================
# PASSENGER CRUD
# =========================================================================

@app.route('/api/passengers', methods=['GET'])
def get_passengers():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("SELECT PassengerID, PassengerName, CNIC, Phone, Gender FROM Passengers ORDER BY PassengerID DESC")
        passengers = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(passengers)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/passengers', methods=['POST'])
def add_passenger():
    data = request.json
    name = data.get('PassengerName')
    cnic = data.get('CNIC')
    phone = data.get('Phone')
    gender = data.get('Gender')
    
    if not name or not cnic or not phone or not gender:
        return jsonify({'error': 'All passenger details are required.'}), 400
        
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Duplicate CNIC check
        cursor.execute("SELECT 1 FROM Passengers WHERE CNIC = ?", (cnic,))
        if cursor.fetchone():
            return jsonify({'error': 'CNIC already exists. Duplicate CNIC is not allowed.'}), 400
            
        cursor.execute("INSERT INTO Passengers (PassengerName, CNIC, Phone, Gender) VALUES (?, ?, ?, ?)", 
                       (name, cnic, phone, gender))
        conn.commit()
        return jsonify({'success': True, 'message': 'Passenger added successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/passengers/<int:passenger_id>', methods=['PUT'])
def update_passenger(passenger_id):
    data = request.json
    name = data.get('PassengerName')
    cnic = data.get('CNIC')
    phone = data.get('Phone')
    gender = data.get('Gender')
    
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Duplicate CNIC check excluding current passenger
        cursor.execute("SELECT 1 FROM Passengers WHERE CNIC = ? AND PassengerID <> ?", (cnic, passenger_id))
        if cursor.fetchone():
            return jsonify({'error': 'Another passenger already has this CNIC.'}), 400
            
        cursor.execute("UPDATE Passengers SET PassengerName = ?, CNIC = ?, Phone = ?, Gender = ? WHERE PassengerID = ?", 
                       (name, cnic, phone, gender, passenger_id))
        conn.commit()
        return jsonify({'success': True, 'message': 'Passenger updated successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/passengers/<int:passenger_id>', methods=['DELETE'])
def delete_passenger(passenger_id):
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("DELETE FROM Passengers WHERE PassengerID = ?", (passenger_id,))
        conn.commit()
        return jsonify({'success': True, 'message': 'Passenger deleted successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# =========================================================================
# TRAIN CRUD
# =========================================================================

@app.route('/api/trains', methods=['GET'])
def get_trains():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("SELECT TrainID, TrainName, TotalSeats, AvailableSeats, TrainStatus FROM Trains ORDER BY TrainID DESC")
        trains = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(trains)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/trains', methods=['POST'])
def add_train():
    data = request.json
    name = data.get('TrainName')
    total_seats = data.get('TotalSeats')
    status = data.get('TrainStatus', 'Active')
    
    if not name or not total_seats:
        return jsonify({'error': 'Train Name and Total Seats are required.'}), 400
        
    try:
        seats_val = int(total_seats)
        if seats_val <= 0:
            return jsonify({'error': 'Total Seats must be greater than 0.'}), 400
    except ValueError:
        return jsonify({'error': 'Total Seats must be a valid integer.'}), 400
        
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Duplicate name check
        cursor.execute("SELECT 1 FROM Trains WHERE TrainName = ?", (name,))
        if cursor.fetchone():
            return jsonify({'error': 'Train Name already exists.'}), 400
            
        # For a new train, AvailableSeats = TotalSeats
        cursor.execute("INSERT INTO Trains (TrainName, TotalSeats, AvailableSeats, TrainStatus) VALUES (?, ?, ?, ?)", 
                       (name, seats_val, seats_val, status))
        conn.commit()
        return jsonify({'success': True, 'message': 'Train added successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/trains/<int:train_id>', methods=['PUT'])
def update_train(train_id):
    data = request.json
    name = data.get('TrainName')
    total_seats = int(data.get('TotalSeats'))
    status = data.get('TrainStatus')
    
    if total_seats <= 0:
         return jsonify({'error': 'Total Seats must be positive.'}), 400
         
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Name duplicate check excluding current
        cursor.execute("SELECT 1 FROM Trains WHERE TrainName = ? AND TrainID <> ?", (name, train_id))
        if cursor.fetchone():
            return jsonify({'error': 'Another train already has this name.'}), 400
            
        # Get original train stats to calculate change in seats
        cursor.execute("SELECT TotalSeats, AvailableSeats FROM Trains WHERE TrainID = ?", (train_id,))
        orig = cursor.fetchone()
        if not orig:
            return jsonify({'error': 'Train not found.'}), 404
            
        diff_seats = total_seats - orig.TotalSeats
        new_avail = orig.AvailableSeats + diff_seats
        
        if new_avail < 0:
            return jsonify({'error': 'Cannot reduce total seats below current booked count.'}), 400
            
        cursor.execute("UPDATE Trains SET TrainName = ?, TotalSeats = ?, AvailableSeats = ?, TrainStatus = ? WHERE TrainID = ?", 
                       (name, total_seats, new_avail, status, train_id))
        conn.commit()
        return jsonify({'success': True, 'message': 'Train updated successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/trains/<int:train_id>', methods=['DELETE'])
def delete_train(train_id):
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Check if bookings exist on this train
        cursor.execute("SELECT 1 FROM Bookings WHERE TrainID = ?", (train_id,))
        if cursor.fetchone():
            return jsonify({'error': 'Cannot delete train. Active reservations exist.'}), 400
            
        cursor.execute("DELETE FROM Trains WHERE TrainID = ?", (train_id,))
        conn.commit()
        return jsonify({'success': True, 'message': 'Train deleted successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# =========================================================================
# STATION CRUD
# =========================================================================

@app.route('/api/stations', methods=['GET'])
def get_stations():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("SELECT StationID, StationName, City FROM Stations ORDER BY StationName ASC")
        stations = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(stations)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/stations', methods=['POST'])
def add_station():
    data = request.json
    name = data.get('StationName')
    city = data.get('City')
    
    if not name or not city:
        return jsonify({'error': 'Station Name and City are required.'}), 400
        
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Unique check
        cursor.execute("SELECT 1 FROM Stations WHERE StationName = ?", (name,))
        if cursor.fetchone():
            return jsonify({'error': 'Station Name already exists.'}), 400
            
        cursor.execute("INSERT INTO Stations (StationName, City) VALUES (?, ?)", (name, city))
        conn.commit()
        return jsonify({'success': True, 'message': 'Station added successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/stations/<int:station_id>', methods=['PUT'])
def update_station(station_id):
    data = request.json
    name = data.get('StationName')
    city = data.get('City')
    
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Duplicate check excluding current
        cursor.execute("SELECT 1 FROM Stations WHERE StationName = ? AND StationID <> ?", (name, station_id))
        if cursor.fetchone():
            return jsonify({'error': 'Another station already has this name.'}), 400
            
        cursor.execute("UPDATE Stations SET StationName = ?, City = ? WHERE StationID = ?", (name, city, station_id))
        conn.commit()
        return jsonify({'success': True, 'message': 'Station updated successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/stations/<int:station_id>', methods=['DELETE'])
def delete_station(station_id):
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Check if used in routes
        cursor.execute("SELECT 1 FROM Routes WHERE SourceStationID = ? OR DestinationStationID = ?", (station_id, station_id))
        if cursor.fetchone():
            return jsonify({'error': 'Cannot delete station. It is currently linked to active train routes.'}), 400
            
        cursor.execute("DELETE FROM Stations WHERE StationID = ?", (station_id,))
        conn.commit()
        return jsonify({'success': True, 'message': 'Station deleted successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# =========================================================================
# ROUTE CRUD
# =========================================================================

@app.route('/api/routes', methods=['GET'])
def get_routes():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT r.RouteID, r.TrainID, t.TrainName, 
                   r.SourceStationID, s1.StationName AS SourceStation, s1.City AS SourceCity,
                   r.DestinationStationID, s2.StationName AS DestinationStation, s2.City AS DestinationCity,
                   r.Distance
            FROM Routes r
            INNER JOIN Trains t ON r.TrainID = t.TrainID
            INNER JOIN Stations s1 ON r.SourceStationID = s1.StationID
            INNER JOIN Stations s2 ON r.DestinationStationID = s2.StationID
            ORDER BY r.RouteID DESC
        """)
        routes = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(routes)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/routes', methods=['POST'])
def add_route():
    data = request.json
    train_id = data.get('TrainID')
    src_id = data.get('SourceStationID')
    dest_id = data.get('DestinationStationID')
    distance = data.get('Distance')
    
    if not train_id or not src_id or not dest_id or not distance:
        return jsonify({'error': 'All route fields are required.'}), 400
        
    try:
        dist_val = float(distance)
        if dist_val <= 0:
            return jsonify({'error': 'Distance must be positive.'}), 400
    except ValueError:
        return jsonify({'error': 'Distance must be a valid number.'}), 400
        
    if src_id == dest_id:
        return jsonify({'error': 'Source and Destination stations cannot be the same.'}), 400
        
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Unique check: Train Route
        cursor.execute("SELECT 1 FROM Routes WHERE TrainID = ? AND SourceStationID = ? AND DestinationStationID = ?", 
                       (train_id, src_id, dest_id))
        if cursor.fetchone():
            return jsonify({'error': 'This train route mapping already exists.'}), 400
            
        cursor.execute("INSERT INTO Routes (TrainID, SourceStationID, DestinationStationID, Distance) VALUES (?, ?, ?, ?)", 
                       (train_id, src_id, dest_id, dist_val))
        conn.commit()
        return jsonify({'success': True, 'message': 'Route added successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/routes/<int:route_id>', methods=['PUT'])
def update_route(route_id):
    data = request.json
    train_id = data.get('TrainID')
    src_id = data.get('SourceStationID')
    dest_id = data.get('DestinationStationID')
    distance = float(data.get('Distance'))
    
    if distance <= 0:
        return jsonify({'error': 'Distance must be positive.'}), 400
        
    if src_id == dest_id:
        return jsonify({'error': 'Source and Destination stations cannot be the same.'}), 400
        
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Unique check excluding current
        cursor.execute("SELECT 1 FROM Routes WHERE TrainID = ? AND SourceStationID = ? AND DestinationStationID = ? AND RouteID <> ?", 
                       (train_id, src_id, dest_id, route_id))
        if cursor.fetchone():
            return jsonify({'error': 'Another route with the same mapping already exists.'}), 400
            
        cursor.execute("UPDATE Routes SET TrainID = ?, SourceStationID = ?, DestinationStationID = ?, Distance = ? WHERE RouteID = ?", 
                       (train_id, src_id, dest_id, distance, route_id))
        conn.commit()
        return jsonify({'success': True, 'message': 'Route updated successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/routes/<int:route_id>', methods=['DELETE'])
def delete_route(route_id):
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("DELETE FROM Routes WHERE RouteID = ?", (route_id,))
        conn.commit()
        return jsonify({'success': True, 'message': 'Route deleted successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# =========================================================================
# BOOKING OPERATIONS (Stored Procedures & Transactions)
# =========================================================================

@app.route('/api/bookings', methods=['GET'])
def get_bookings():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        # Fetch from our detail view
        cursor.execute("SELECT BookingID, PassengerID, PassengerName, CNIC, Phone, TrainID, TrainName, SourceStation, DestinationStation, SeatsBooked, TotalFare, PaymentStatus, PaymentAmount, BookingDate, JourneyDate FROM vw_PassengerBookingDetails ORDER BY BookingID DESC")
        bookings = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(bookings)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/bookings/book', methods=['POST'])
def book_ticket():
    data = request.json
    passenger_id = data.get('PassengerID')
    train_id = data.get('TrainID')
    seats_booked = data.get('SeatsBooked')
    journey_date = data.get('JourneyDate')
    payment_amount = data.get('PaymentAmount', 0.0)
    
    if not passenger_id or not train_id or not seats_booked or not journey_date:
        return jsonify({'error': 'Passenger, Train, Seats, and Journey Date are required.'}), 400
        
    try:
        seats_val = int(seats_booked)
        if seats_val <= 0:
            return jsonify({'error': 'Seats booked must be positive.'}), 400
    except ValueError:
        return jsonify({'error': 'Seats booked must be an integer.'}), 400
        
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Calculate expected fare first to inform user or check balance
        cursor.execute("SELECT Distance FROM Routes WHERE TrainID = ?", (train_id,))
        row_dist = cursor.fetchone()
        distance = float(row_dist[0]) if row_dist else 100.00
        calculated_fare = distance * 2.50 * seats_val
        
        # Run Stored Procedure `usp_BookTicket`
        # Syntax in T-SQL: EXEC usp_BookTicket @PassengerID, @TrainID, @SeatsBooked, @JourneyDate, @PaymentAmount, @GeneratedBookingID OUTPUT
        
        # We declare a variable in T-SQL to capture the output parameter
        sql = """
        DECLARE @out_id INT;
        EXEC usp_BookTicket 
            @PassengerID = ?, 
            @TrainID = ?, 
            @SeatsBooked = ?, 
            @JourneyDate = ?, 
            @PaymentAmount = ?, 
            @GeneratedBookingID = @out_id OUTPUT;
        SELECT @out_id AS BookingID;
        """
        
        cursor.execute(sql, (passenger_id, train_id, seats_val, journey_date, payment_amount))
        row = cursor.fetchone()
        
        if row and row.BookingID:
            conn.commit()
            return jsonify({
                'success': True,
                'message': 'Tickets booked successfully!',
                'BookingID': row.BookingID,
                'TotalFare': calculated_fare
            })
        else:
            conn.rollback()
            return jsonify({'error': 'Stored procedure executed but failed to return Booking ID.'}), 500
            
    except Exception as e:
        # If any constraint fails, Pyodbc raises Exception; we return the clean message
        err_msg = str(e)
        # Parse SQL Server user-defined error messages
        if "[SQL Server]" in err_msg:
            err_msg = err_msg.split("[SQL Server]")[-1].replace("}", "").strip()
        return jsonify({'error': err_msg}), 400
    finally:
        cursor.close()
        conn.close()

@app.route('/api/bookings/<int:booking_id>', methods=['DELETE'])
def cancel_booking(booking_id):
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        
        # Call Stored Procedure `usp_CancelTicket`
        cursor.execute("EXEC usp_CancelTicket @BookingID = ?", (booking_id,))
        conn.commit()
        return jsonify({'success': True, 'message': 'Booking cancelled and tickets refunded successfully.'})
    except Exception as e:
        err_msg = str(e)
        if "[SQL Server]" in err_msg:
            err_msg = err_msg.split("[SQL Server]")[-1].replace("}", "").strip()
        return jsonify({'error': err_msg}), 400
    finally:
        cursor.close()
        conn.close()

# =========================================================================
# PAYMENT MANAGEMENT
# =========================================================================

@app.route('/api/payments', methods=['GET'])
def get_payments():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT p.PaymentID, p.BookingID, pas.PassengerName, t.TrainName, 
                   p.Amount, p.PaymentDate, p.PaymentStatus 
            FROM Payments p
            INNER JOIN Bookings b ON p.BookingID = b.BookingID
            INNER JOIN Passengers pas ON b.PassengerID = pas.PassengerID
            INNER JOIN Trains t ON b.TrainID = t.TrainID
            ORDER BY p.PaymentID DESC
        """)
        payments = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(payments)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/payments/<int:payment_id>', methods=['PUT'])
def update_payment_status(payment_id):
    data = request.json
    status = data.get('PaymentStatus')
    
    if status not in ['Paid', 'Pending', 'Refunded']:
        return jsonify({'error': 'Invalid status value.'}), 400
        
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("UPDATE Payments SET PaymentStatus = ? WHERE PaymentID = ?", (status, payment_id))
        conn.commit()
        return jsonify({'success': True, 'message': 'Payment status updated successfully.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# =========================================================================
# TICKET RETRIEVAL
# =========================================================================

@app.route('/api/tickets/booking/<int:booking_id>', methods=['GET'])
def get_booking_tickets(booking_id):
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT tck.TicketID, tck.SeatNumber, tck.JourneyDate, 
                   b.BookingID, b.SeatsBooked, b.TotalFare, b.BookingDate,
                   p.PassengerName, p.CNIC, p.Phone,
                   tr.TrainName,
                   s1.StationName AS SourceStation, s1.City AS SourceCity,
                   s2.StationName AS DestinationStation, s2.City AS DestinationCity
            FROM Tickets tck
            INNER JOIN Bookings b ON tck.BookingID = b.BookingID
            INNER JOIN Passengers p ON b.PassengerID = p.PassengerID
            INNER JOIN Trains tr ON b.TrainID = tr.TrainID
            LEFT JOIN Routes r ON tr.TrainID = r.TrainID
            LEFT JOIN Stations s1 ON r.SourceStationID = s1.StationID
            LEFT JOIN Stations s2 ON r.DestinationStationID = s2.StationID
            WHERE tck.BookingID = ?
        """, (booking_id,))
        tickets = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(tickets)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# =========================================================================
# REPORTS ENDPOINTS
# =========================================================================

# Report 1: Passenger Booking Report (JOINs)
@app.route('/api/reports/passenger-booking', methods=['GET'])
def report_passenger_booking():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT 
                b.BookingID,
                p.PassengerName,
                p.CNIC,
                t.TrainName,
                src.StationName AS Source,
                dest.StationName AS Destination,
                b.SeatsBooked,
                b.TotalFare,
                pm.PaymentStatus,
                b.BookingDate
            FROM Bookings b
            INNER JOIN Passengers p ON b.PassengerID = p.PassengerID
            INNER JOIN Trains t ON b.TrainID = t.TrainID
            INNER JOIN Routes r ON t.TrainID = r.TrainID
            INNER JOIN Stations src ON r.SourceStationID = src.StationID
            INNER JOIN Stations dest ON r.DestinationStationID = dest.StationID
            LEFT JOIN Payments pm ON b.BookingID = pm.BookingID
            ORDER BY b.BookingID DESC
        """)
        report_data = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(report_data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# Report 2: Train Revenue Report (SUM, COUNT, JOINs)
@app.route('/api/reports/train-revenue', methods=['GET'])
def report_train_revenue():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT 
                t.TrainID,
                t.TrainName,
                COUNT(b.BookingID) AS TotalBookings,
                ISNULL(SUM(b.SeatsBooked), 0) AS TotalSeatsSold,
                ISNULL(SUM(pm.Amount), 0) AS RevenueGenerated,
                t.TrainStatus
            FROM Trains t
            LEFT JOIN Bookings b ON t.TrainID = b.TrainID
            LEFT JOIN Payments pm ON b.BookingID = pm.BookingID AND pm.PaymentStatus = 'Paid'
            GROUP BY t.TrainID, t.TrainName, t.TrainStatus
            ORDER BY RevenueGenerated DESC
        """)
        report_data = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(report_data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# Report 3: Most Popular Train Report (Subquery & Joins)
@app.route('/api/reports/most-popular', methods=['GET'])
def report_most_popular():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT 
                t.TrainID,
                t.TrainName,
                (SELECT COUNT(*) FROM Bookings b WHERE b.TrainID = t.TrainID) AS TotalBookingCount,
                t.TotalSeats - t.AvailableSeats AS OccupiedSeats
            FROM Trains t
            WHERE t.TrainID = (
                SELECT TOP 1 TrainID 
                FROM Bookings 
                GROUP BY TrainID 
                ORDER BY COUNT(*) DESC
            )
        """)
        report_data = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(report_data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# Report 4: Available Seats Report (Functions & JOINs)
@app.route('/api/reports/available-seats', methods=['GET'])
def report_available_seats():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT 
                t.TrainName,
                src.StationName + ' to ' + dest.StationName AS RouteName,
                t.TotalSeats,
                t.AvailableSeats,
                CAST((CAST(t.AvailableSeats AS FLOAT) / t.TotalSeats * 100) AS DECIMAL(5,2)) AS AvailablePercentage
            FROM Trains t
            INNER JOIN Routes r ON t.TrainID = r.TrainID
            INNER JOIN Stations src ON r.SourceStationID = src.StationID
            INNER JOIN Stations dest ON r.DestinationStationID = dest.StationID
            WHERE t.TrainStatus = 'Active' AND t.AvailableSeats > 0
            ORDER BY t.AvailableSeats DESC
        """)
        report_data = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(report_data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# Report 5: Payment Status (Above Average subquery & JOINs)
@app.route('/api/reports/payment-status', methods=['GET'])
def report_payment_status():
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT 
                b.BookingID,
                p.PassengerName,
                t.TrainName,
                b.TotalFare,
                pm.Amount AS AmountPaid,
                pm.PaymentStatus,
                pm.PaymentDate
            FROM Bookings b
            INNER JOIN Passengers p ON b.PassengerID = p.PassengerID
            INNER JOIN Trains t ON b.TrainID = t.TrainID
            INNER JOIN Payments pm ON b.BookingID = pm.BookingID
            WHERE pm.Amount > (SELECT AVG(TotalFare) FROM Bookings)
            ORDER BY pm.Amount DESC
        """)
        report_data = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(report_data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# SP Revenue Report: usp_GenerateRevenueReport
@app.route('/api/reports/revenue-by-dates', methods=['POST'])
def report_revenue_by_dates():
    data = request.json
    start_date = data.get('start_date')
    end_date = data.get('end_date')
    
    if not start_date or not end_date:
        return jsonify({'error': 'Start Date and End Date are required.'}), 400
        
    try:
        conn = database.get_db_connection(use_app_db=True)
        cursor = conn.cursor()
        cursor.execute("EXEC usp_GenerateRevenueReport @StartDate = ?, @EndDate = ?", (start_date, end_date))
        report_data = rows_to_dicts(cursor, cursor.fetchall())
        return jsonify(report_data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

# DB Reset API (for demonstration/admin safety)
@app.route('/api/db/reset', methods=['POST'])
def db_reset():
    try:
        database.initialize_database()
        return jsonify({'success': True, 'message': 'Database RailsphereDB successfully re-initialized and seeded.'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# =========================================================================
# RUN THE APPLICATION
# =========================================================================

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
