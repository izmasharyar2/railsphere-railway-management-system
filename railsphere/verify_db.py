import database
import pyodbc
from datetime import datetime, date

def run_tests():
    print("=============================================================")
    print("      RAILSPHERE DATABASE AUTOMATED VERIFICATION CHECKS      ")
    print("=============================================================")

    # Test 1: Connect to Database
    try:
        conn = database.get_db_connection(use_app_db=True)
        print(" [PASS] Test 1: Successfully connected to RailsphereDB.")
    except Exception as e:
        print(f" [FAIL] Test 1: Database connection failed. Error: {e}")
        return
        
    cursor = conn.cursor()

    # Test 2: Verify Duplicate CNIC Constraint
    print("\n Running Test 2: Duplicate CNIC check...")
    try:
        # We try to insert two passengers with the exact same CNIC
        cursor.execute("INSERT INTO Passengers (PassengerName, CNIC, Phone, Gender) VALUES ('Test Dup 1', '99999-9999999-9', '0300-9999999', 'Male')")
        cursor.execute("INSERT INTO Passengers (PassengerName, CNIC, Phone, Gender) VALUES ('Test Dup 2', '99999-9999999-9', '0300-9999999', 'Female')")
        conn.commit()
        print(" [FAIL] Test 2: Database permitted duplicate CNIC! UNIQUE constraint failed.")
    except pyodbc.Error as e:
        conn.rollback()
        if "UNIQUE KEY" in str(e) or "Violation of UNIQUE KEY constraint" in str(e):
            print(" [PASS] Test 2: Duplicate CNIC rejected. UNIQUE constraint functioning correctly.")
        else:
            print(f" [FAIL] Test 2: Unexpected error during UNIQUE test: {e}")
            
    # Clean up Test 2 temp records
    try:
        cursor.execute("DELETE FROM Passengers WHERE CNIC = '99999-9999999-9'")
        conn.commit()
    except Exception:
        pass

    # Test 3: Stored Procedure & Trigger Booking execution (Transaction)
    print("\n Running Test 3: Ticket booking transaction & automatic seat reduction via trigger...")
    try:
        # Get seats prior to booking on train Bullet-01 (TrainID: 1)
        cursor.execute("SELECT AvailableSeats FROM Trains WHERE TrainID = 1")
        seats_before = cursor.fetchone()[0]
        
        # Execute booking using Stored Procedure
        # SP signature: usp_BookTicket @PassengerID, @TrainID, @SeatsBooked, @JourneyDate, @PaymentAmount, @GeneratedBookingID OUTPUT
        sql = """
        DECLARE @out_id INT;
        EXEC usp_BookTicket 
            @PassengerID = 1, 
            @TrainID = 1, 
            @SeatsBooked = 3, 
            @JourneyDate = '2026-08-15', 
            @PaymentAmount = 9075.00, 
            @GeneratedBookingID = @out_id OUTPUT;
        SELECT @out_id AS BookingID;
        """
        cursor.execute(sql)
        booking_id = cursor.fetchone()[0]
        conn.commit()
        
        if booking_id:
            print(f" [PASS] Stored Procedure executed. Generated Booking ID: {booking_id}")
            
            # Check seat count reduction
            cursor.execute("SELECT AvailableSeats FROM Trains WHERE TrainID = 1")
            seats_after = cursor.fetchone()[0]
            
            if seats_before - seats_after == 3:
                print(f" [PASS] Trigger works! Seats reduced from {seats_before} to {seats_after}.")
            else:
                print(f" [FAIL] Seat reduction mismatch. Before: {seats_before}, After: {seats_after} (Expected reduction of 3)")
                
            # Verify tickets generated
            cursor.execute("SELECT COUNT(*) FROM Tickets WHERE BookingID = ?", (booking_id,))
            t_count = cursor.fetchone()[0]
            if t_count == 3:
                print(f" [PASS] Ticket generator works! Generated {t_count} individual tickets.")
            else:
                print(f" [FAIL] Ticket count mismatch. Generated {t_count} (Expected 3)")
                
            # Verify Payment recorded
            cursor.execute("SELECT Amount, PaymentStatus FROM Payments WHERE BookingID = ?", (booking_id,))
            pay = cursor.fetchone()
            if pay and pay.Amount == 9075.00 and pay.PaymentStatus == 'Paid':
                print(f" [PASS] Payment recorded correctly. Amount: ${pay.Amount}, Status: {pay.PaymentStatus}.")
            else:
                print(f" [FAIL] Payment log error. Record: {pay}")
                
            # Verify Audit Log
            cursor.execute("SELECT COUNT(*) FROM BookingLogs WHERE BookingID = ? AND ActionType = 'INSERT'", (booking_id,))
            logs_count = cursor.fetchone()[0]
            if logs_count > 0:
                print(" [PASS] Audit trigger logged the insertion.")
            else:
                print(" [FAIL] Booking insert audit log is missing.")
        else:
            print(" [FAIL] Stored Procedure failed to return Booking ID.")
            
    except Exception as e:
        conn.rollback()
        print(f" [FAIL] Test 3: Booking transaction failed. Error: {e}")
        booking_id = None

    # Test 4: Cancellation and Restoration (usp_CancelTicket)
    if booking_id:
        print("\n Running Test 4: Booking cancellation & automatic seat restoration via trigger...")
        try:
            cursor.execute("SELECT AvailableSeats FROM Trains WHERE TrainID = 1")
            seats_before_cancel = cursor.fetchone()[0]
            
            # Execute cancellation
            cursor.execute("EXEC usp_CancelTicket @BookingID = ?", (booking_id,))
            conn.commit()
            
            # Verify booking deleted
            cursor.execute("SELECT COUNT(*) FROM Bookings WHERE BookingID = ?", (booking_id,))
            b_count = cursor.fetchone()[0]
            
            # Verify payment marked Refunded
            cursor.execute("SELECT PaymentStatus FROM Payments WHERE BookingID = ?", (booking_id,))
            pay_row = cursor.fetchone()
            pay_status = pay_row[0] if pay_row else 'None'
            
            # Verify seats restored
            cursor.execute("SELECT AvailableSeats FROM Trains WHERE TrainID = 1")
            seats_after_cancel = cursor.fetchone()[0]
            
            # Verify cancel log
            cursor.execute("SELECT COUNT(*) FROM BookingLogs WHERE BookingID = ? AND ActionType = 'DELETE'", (booking_id,))
            cancel_logs = cursor.fetchone()[0]

            if b_count == 0 and (pay_status == 'Refunded' or pay_status == 'None') and seats_after_cancel - seats_before_cancel == 3:
                print(" [PASS] Cancellation successful. Bookings deleted, Payments cascade deleted.")
                print(f" [PASS] Trigger works! Seats restored from {seats_before_cancel} to {seats_after_cancel}.")
                if cancel_logs > 0:
                    print(" [PASS] Audit trigger logged the deletion.")
                else:
                    print(" [FAIL] Booking delete audit log is missing.")
            else:
                print(f" [FAIL] Cancellation checks failed. Bookings count: {b_count}, Payment Status: {pay_status}, Seats: {seats_before_cancel} -> {seats_after_cancel}")
        except Exception as e:
            conn.rollback()
            print(f" [FAIL] Test 4: Cancellation failed. Error: {e}")

    # Test 5: Verify Views Execution
    print("\n Running Test 5: Running SELECT queries against database Views...")
    try:
        cursor.execute("SELECT TOP 1 PassengerName, TrainName, TotalFare FROM vw_PassengerBookingDetails")
        row1 = cursor.fetchone()
        print(" [PASS] View 1 (vw_PassengerBookingDetails) is valid and queries successfully.")
        
        cursor.execute("SELECT TOP 1 TrainName, TotalRevenueCollected FROM vw_RevenueSummaryReport")
        row2 = cursor.fetchone()
        print(" [PASS] View 2 (vw_RevenueSummaryReport) is valid and queries successfully.")
    except Exception as e:
        print(f" [FAIL] Test 5: View selection failed. Error: {e}")

    cursor.close()
    conn.close()
    
    print("\n=============================================================")
    print("                     VERIFICATION COMPLETE                   ")
    print("=============================================================")

if __name__ == "__main__":
    run_tests()
