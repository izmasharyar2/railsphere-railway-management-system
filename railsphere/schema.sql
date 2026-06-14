-- RAILSPHERE DATABASE SCHEMA & INITIALIZATION SCRIPT
-- For SQL Server 2022 / LocalDB / Express

-- Recreate Database if it exists
USE master;
GO

IF EXISTS (SELECT * FROM sys.databases WHERE name = 'RailsphereDB')
BEGIN
    ALTER DATABASE RailsphereDB SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE RailsphereDB;
END
GO

CREATE DATABASE RailsphereDB;
GO

USE RailsphereDB;
GO

-- =========================================================================
-- 1. DATABASE TABLES & CONSTRAINTS
-- =========================================================================

-- 1.1 USERS
CREATE TABLE Users (
    UserID INT IDENTITY(1,1) PRIMARY KEY,
    FullName VARCHAR(100) NOT NULL,
    Email VARCHAR(100) NOT NULL UNIQUE,
    Password VARCHAR(255) NOT NULL, -- Stored securely (plain/hashed depending on backend)
    Role VARCHAR(20) NOT NULL CHECK (Role IN ('Admin', 'Staff'))
);

-- 1.2 PASSENGERS
CREATE TABLE Passengers (
    PassengerID INT IDENTITY(1,1) PRIMARY KEY,
    PassengerName VARCHAR(100) NOT NULL,
    CNIC VARCHAR(15) NOT NULL UNIQUE,
    Phone VARCHAR(20) NOT NULL,
    Gender VARCHAR(10) NOT NULL CHECK (Gender IN ('Male', 'Female', 'Other'))
);

-- 1.3 TRAINS
CREATE TABLE Trains (
    TrainID INT IDENTITY(1,1) PRIMARY KEY,
    TrainName VARCHAR(100) NOT NULL UNIQUE,
    TotalSeats INT NOT NULL CHECK (TotalSeats > 0),
    AvailableSeats INT NOT NULL DEFAULT 0,
    TrainStatus VARCHAR(20) NOT NULL DEFAULT 'Active' CHECK (TrainStatus IN ('Active', 'Maintenance', 'Cancelled')),
    CONSTRAINT CK_AvailableSeats CHECK (AvailableSeats >= 0 AND AvailableSeats <= TotalSeats)
);

-- 1.4 STATIONS
CREATE TABLE Stations (
    StationID INT IDENTITY(1,1) PRIMARY KEY,
    StationName VARCHAR(100) NOT NULL UNIQUE,
    City VARCHAR(50) NOT NULL
);

-- 1.5 ROUTES
CREATE TABLE Routes (
    RouteID INT IDENTITY(1,1) PRIMARY KEY,
    TrainID INT NOT NULL,
    SourceStationID INT NOT NULL,
    DestinationStationID INT NOT NULL,
    Distance DECIMAL(8,2) NOT NULL CHECK (Distance > 0),
    FOREIGN KEY (TrainID) REFERENCES Trains(TrainID) ON DELETE CASCADE,
    FOREIGN KEY (SourceStationID) REFERENCES Stations(StationID),
    FOREIGN KEY (DestinationStationID) REFERENCES Stations(StationID),
    CONSTRAINT UQ_TrainRoute UNIQUE (TrainID, SourceStationID, DestinationStationID),
    CONSTRAINT CK_NoSelfRoute CHECK (SourceStationID <> DestinationStationID)
);

-- 1.6 BOOKINGS
CREATE TABLE Bookings (
    BookingID INT IDENTITY(1,1) PRIMARY KEY,
    PassengerID INT NOT NULL,
    TrainID INT NOT NULL,
    BookingDate DATETIME NOT NULL DEFAULT GETDATE(),
    SeatsBooked INT NOT NULL CHECK (SeatsBooked > 0),
    TotalFare DECIMAL(10,2) NOT NULL CHECK (TotalFare >= 0),
    FOREIGN KEY (PassengerID) REFERENCES Passengers(PassengerID) ON DELETE CASCADE,
    FOREIGN KEY (TrainID) REFERENCES Trains(TrainID) ON DELETE NO ACTION
);

-- 1.7 PAYMENTS
CREATE TABLE Payments (
    PaymentID INT IDENTITY(1,1) PRIMARY KEY,
    BookingID INT NOT NULL,
    Amount DECIMAL(10,2) NOT NULL CHECK (Amount >= 0),
    PaymentDate DATETIME NOT NULL DEFAULT GETDATE(),
    PaymentStatus VARCHAR(20) NOT NULL DEFAULT 'Pending' CHECK (PaymentStatus IN ('Paid', 'Pending', 'Refunded')),
    FOREIGN KEY (BookingID) REFERENCES Bookings(BookingID) ON DELETE CASCADE
);

-- 1.8 TICKETS
CREATE TABLE Tickets (
    TicketID INT IDENTITY(1,1) PRIMARY KEY,
    BookingID INT NOT NULL,
    SeatNumber VARCHAR(10) NOT NULL,
    JourneyDate DATE NOT NULL,
    FOREIGN KEY (BookingID) REFERENCES Bookings(BookingID) ON DELETE CASCADE
);

-- 1.9 BOOKINGLOGS (AUDIT)
CREATE TABLE BookingLogs (
    LogID INT IDENTITY(1,1) PRIMARY KEY,
    BookingID INT NOT NULL,
    ActionType VARCHAR(10) NOT NULL CHECK (ActionType IN ('INSERT', 'UPDATE', 'DELETE')),
    LogDate DATETIME NOT NULL DEFAULT GETDATE(),
    LogDetails NVARCHAR(MAX) NOT NULL
);
GO

-- =========================================================================
-- 2. VIEWS (Minimum 2)
-- =========================================================================

-- View 1: Passenger Booking Details
CREATE VIEW vw_PassengerBookingDetails AS
SELECT 
    b.BookingID,
    p.PassengerID,
    p.PassengerName,
    p.CNIC,
    p.Phone,
    p.Gender,
    t.TrainID,
    t.TrainName,
    s_src.StationName AS SourceStation,
    s_src.City AS SourceCity,
    s_dest.StationName AS DestinationStation,
    s_dest.City AS DestinationCity,
    b.SeatsBooked,
    b.TotalFare,
    pm.PaymentID,
    pm.PaymentStatus,
    pm.Amount AS PaymentAmount,
    b.BookingDate,
    tck.JourneyDate
FROM Bookings b
INNER JOIN Passengers p ON b.PassengerID = p.PassengerID
INNER JOIN Trains t ON b.TrainID = t.TrainID
LEFT JOIN Routes r ON t.TrainID = r.TrainID
LEFT JOIN Stations s_src ON r.SourceStationID = s_src.StationID
LEFT JOIN Stations s_dest ON r.DestinationStationID = s_dest.StationID
LEFT JOIN Payments pm ON b.BookingID = pm.BookingID
LEFT JOIN (
    SELECT BookingID, MIN(JourneyDate) AS JourneyDate 
    FROM Tickets 
    GROUP BY BookingID
) tck ON b.BookingID = tck.BookingID;
GO

-- View 2: Revenue Summary Report
CREATE VIEW vw_RevenueSummaryReport AS
SELECT 
    t.TrainID,
    t.TrainName,
    COUNT(DISTINCT b.BookingID) AS TotalBookings,
    ISNULL(SUM(b.SeatsBooked), 0) AS TotalSeatsBooked,
    ISNULL(SUM(CASE WHEN pm.PaymentStatus = 'Paid' THEN pm.Amount ELSE 0 END), 0) AS TotalRevenueCollected,
    ISNULL(SUM(CASE WHEN pm.PaymentStatus = 'Pending' THEN pm.Amount ELSE 0 END), 0) AS PendingRevenue,
    ISNULL(SUM(CASE WHEN pm.PaymentStatus = 'Refunded' THEN pm.Amount ELSE 0 END), 0) AS RefundedAmount
FROM Trains t
LEFT JOIN Bookings b ON t.TrainID = b.TrainID
LEFT JOIN Payments pm ON b.BookingID = pm.BookingID
GROUP BY t.TrainID, t.TrainName;
GO

-- =========================================================================
-- 3. TRIGGERS (Minimum 2)
-- =========================================================================

-- Trigger 1: Automatically manage available seats on bookings insertion/deletion
CREATE TRIGGER trg_UpdateSeatsOnBooking
ON Bookings
AFTER INSERT, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    
    -- If booking is inserted, reduce available seats
    IF EXISTS (SELECT * FROM inserted)
    BEGIN
        UPDATE t
        SET t.AvailableSeats = t.AvailableSeats - i.SeatsBooked
        FROM Trains t
        INNER JOIN inserted i ON t.TrainID = i.TrainID;
    END
    
    -- If booking is deleted, restore available seats
    IF EXISTS (SELECT * FROM deleted)
    BEGIN
        UPDATE t
        SET t.AvailableSeats = t.AvailableSeats + d.SeatsBooked
        FROM Trains t
        INNER JOIN deleted d ON t.TrainID = d.TrainID;
    END
END;
GO

-- Trigger 2: Automatically write Booking Logs for Auditing
CREATE TRIGGER trg_BookingAuditLog
ON Bookings
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    
    -- INSERT Action
    IF EXISTS (SELECT * FROM inserted) AND NOT EXISTS (SELECT * FROM deleted)
    BEGIN
        INSERT INTO BookingLogs (BookingID, ActionType, LogDate, LogDetails)
        SELECT 
            BookingID, 
            'INSERT', 
            GETDATE(), 
            'Booking created for Passenger ID ' + CAST(PassengerID AS VARCHAR) + ' on Train ID ' + CAST(TrainID AS VARCHAR) + ' with ' + CAST(SeatsBooked AS VARCHAR) + ' seats.'
        FROM inserted;
    END
    
    -- UPDATE Action
    IF EXISTS (SELECT * FROM inserted) AND EXISTS (SELECT * FROM deleted)
    BEGIN
        INSERT INTO BookingLogs (BookingID, ActionType, LogDate, LogDetails)
        SELECT 
            i.BookingID, 
            'UPDATE', 
            GETDATE(), 
            'Booking updated. Seats changed from ' + CAST(d.SeatsBooked AS VARCHAR) + ' to ' + CAST(i.SeatsBooked AS VARCHAR) + '.'
        FROM inserted i
        INNER JOIN deleted d ON i.BookingID = d.BookingID;
    END
    
    -- DELETE Action
    IF EXISTS (SELECT * FROM deleted) AND NOT EXISTS (SELECT * FROM inserted)
    BEGIN
        INSERT INTO BookingLogs (BookingID, ActionType, LogDate, LogDetails)
        SELECT 
            BookingID, 
            'DELETE', 
            GETDATE(), 
            'Booking cancelled/deleted. Refund of fare $' + CAST(TotalFare AS VARCHAR) + ' initiated.'
        FROM deleted;
    END
END;
GO

-- =========================================================================
-- 4. STORED PROCEDURES (Minimum 3)
-- =========================================================================

-- Procedure 1: BookTicket (with TRANSACTION, checks availability, inserts records)
CREATE PROCEDURE usp_BookTicket
    @PassengerID INT,
    @TrainID INT,
    @SeatsBooked INT,
    @JourneyDate DATE,
    @PaymentAmount DECIMAL(10,2),
    @GeneratedBookingID INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    
    DECLARE @AvailableSeats INT;
    DECLARE @TrainStatus VARCHAR(20);
    DECLARE @Distance DECIMAL(8,2);
    
    SELECT @AvailableSeats = AvailableSeats, @TrainStatus = TrainStatus 
    FROM Trains WHERE TrainID = @TrainID;
    
    IF @TrainStatus IS NULL
    BEGIN
        RAISERROR('Train not found.', 16, 1);
        RETURN;
    END

    IF @TrainStatus <> 'Active'
    BEGIN
        RAISERROR('Booking failed. The selected train is currently not Active.', 16, 1);
        RETURN;
    END

    IF @AvailableSeats < @SeatsBooked
    BEGIN
        RAISERROR('Booking failed. Not enough seats available on this train.', 16, 1);
        RETURN;
    END

    -- Calculate Fare: $2.50 per unit distance per seat
    SELECT @Distance = Distance FROM Routes WHERE TrainID = @TrainID;
    IF @Distance IS NULL SET @Distance = 100.00; -- Default fallback
    
    DECLARE @CalculatedFare DECIMAL(10,2) = @Distance * 2.50 * @SeatsBooked;

    BEGIN TRY
        BEGIN TRANSACTION;

        -- 1. Insert Booking (Trigger will fire here and reduce AvailableSeats)
        INSERT INTO Bookings (PassengerID, TrainID, SeatsBooked, TotalFare, BookingDate)
        VALUES (@PassengerID, @TrainID, @SeatsBooked, @CalculatedFare, GETDATE());
        
        SET @GeneratedBookingID = SCOPE_IDENTITY();

        -- 2. Insert Payment
        DECLARE @PaymentStatus VARCHAR(20) = 'Paid';
        IF @PaymentAmount < @CalculatedFare
            SET @PaymentStatus = 'Pending';
            
        INSERT INTO Payments (BookingID, Amount, PaymentDate, PaymentStatus)
        VALUES (@GeneratedBookingID, @PaymentAmount, GETDATE(), @PaymentStatus);

        -- 3. Generate tickets and seat numbers (e.g. S-199, S-200)
        DECLARE @i INT = 1;
        DECLARE @StartSeatNo INT = @AvailableSeats;
        
        WHILE @i <= @SeatsBooked
        BEGIN
            INSERT INTO Tickets (BookingID, SeatNumber, JourneyDate)
            VALUES (@GeneratedBookingID, 'S-' + CAST((@StartSeatNo - @i + 1) AS VARCHAR), @JourneyDate);
            SET @i = @i + 1;
        END
        
        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;
            
        DECLARE @ErrMsg NVARCHAR(4000) = ERROR_MESSAGE();
        RAISERROR(@ErrMsg, 16, 1);
    END CATCH
END;
GO

-- Procedure 2: CancelTicket (Deletes Booking and restores seats)
CREATE PROCEDURE usp_CancelTicket
    @BookingID INT
AS
BEGIN
    SET NOCOUNT ON;
    
    IF NOT EXISTS (SELECT 1 FROM Bookings WHERE BookingID = @BookingID)
    BEGIN
        RAISERROR('Booking not found.', 16, 1);
        RETURN;
    END

    BEGIN TRY
        BEGIN TRANSACTION;

        -- Update Payment to Refunded
        UPDATE Payments 
        SET PaymentStatus = 'Refunded' 
        WHERE BookingID = @BookingID;

        -- Delete booking (This CASCADE deletes Tickets, and the trigger restores AvailableSeats)
        DELETE FROM Bookings 
        WHERE BookingID = @BookingID;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;
            
        DECLARE @ErrMsg NVARCHAR(4000) = ERROR_MESSAGE();
        RAISERROR(@ErrMsg, 16, 1);
    END CATCH
END;
GO

-- Procedure 3: GenerateRevenueReport (Dynamic aggregate report by dates)
CREATE PROCEDURE usp_GenerateRevenueReport
    @StartDate DATETIME,
    @EndDate DATETIME
AS
BEGIN
    SET NOCOUNT ON;
    
    SELECT 
        t.TrainID,
        t.TrainName,
        COUNT(b.BookingID) AS TotalBookings,
        ISNULL(SUM(b.SeatsBooked), 0) AS TotalSeatsSold,
        ISNULL(SUM(p.Amount), 0) AS TotalAmountCollected,
        COUNT(CASE WHEN p.PaymentStatus = 'Refunded' THEN 1 END) AS CancelledBookingsCount
    FROM Trains t
    LEFT JOIN Bookings b ON t.TrainID = b.TrainID AND b.BookingDate BETWEEN @StartDate AND @EndDate
    LEFT JOIN Payments p ON b.BookingID = p.BookingID
    GROUP BY t.TrainID, t.TrainName
    ORDER BY TotalAmountCollected DESC;
END;
GO

-- =========================================================================
-- 5. SEED DATA
-- =========================================================================

-- 5.1 Seed Users
INSERT INTO Users (FullName, Email, Password, Role) VALUES
('Izma Sharyar', 'admin@railsphere.com', 'admin123', 'Admin'),
('John Doe', 'staff@railsphere.com', 'staff123', 'Staff');

-- 5.2 Seed Passengers
INSERT INTO Passengers (PassengerName, CNIC, Phone, Gender) VALUES
('Ali Khan', '35201-1234567-1', '0300-1234567', 'Male'),
('Ayesha Ahmed', '35202-9876543-2', '0321-7654321', 'Female'),
('Muhammad Bilal', '35203-1111111-3', '0333-1112223', 'Male'),
('Sana Fatima', '35204-2222222-4', '0345-4445556', 'Female'),
('Zainab Raza', '35205-3333333-5', '0312-7778889', 'Female');

-- 5.3 Seed Trains
-- AvailableSeats will start equal to TotalSeats
INSERT INTO Trains (TrainName, TotalSeats, AvailableSeats, TrainStatus) VALUES
('Bullet-01', 200, 200, 'Active'),
('Express-02', 150, 150, 'Active'),
('Zephyr-03', 100, 100, 'Active'),
('EcoTrain-04', 120, 120, 'Maintenance');

-- 5.4 Seed Stations
INSERT INTO Stations (StationName, City) VALUES
('Lahore Junction', 'Lahore'),
('Karachi Cantt', 'Karachi'),
('Rawalpindi Station', 'Rawalpindi'),
('Peshawar City', 'Peshawar'),
('Quetta Cantt', 'Quetta');

-- 5.5 Seed Routes
INSERT INTO Routes (TrainID, SourceStationID, DestinationStationID, Distance) VALUES
(1, 1, 2, 1210.00), -- Bullet-01: Lahore -> Karachi
(2, 3, 1, 290.00),  -- Express-02: Rawalpindi -> Lahore
(3, 2, 5, 710.00),  -- Zephyr-03: Karachi -> Quetta
(4, 4, 3, 180.00);  -- EcoTrain-04: Peshawar -> Rawalpindi

-- 5.6 Seed Bookings (using the Stored Procedure to ensure triggers and seat updates fire properly!)
-- We will write a small block to call SPs for initial bookings.
-- Wait, let's just insert directly and let the triggers run, or use standard insert.
-- Let's insert directly. The trigger `trg_UpdateSeatsOnBooking` will fire and update available seats!
-- Ali Khan (ID 1) books Bullet-01 (ID 1), 2 seats. TotalFare: Distance(1210) * 2.5 * 2 = 6050
INSERT INTO Bookings (PassengerID, TrainID, BookingDate, SeatsBooked, TotalFare)
VALUES (1, 1, DATEADD(day, -5, GETDATE()), 2, 6050.00);
DECLARE @Bk1 INT = SCOPE_IDENTITY();
INSERT INTO Payments (BookingID, Amount, PaymentDate, PaymentStatus)
VALUES (@Bk1, 6050.00, DATEADD(day, -5, GETDATE()), 'Paid');
INSERT INTO Tickets (BookingID, SeatNumber, JourneyDate) VALUES
(@Bk1, 'S-200', CAST(DATEADD(day, 2, GETDATE()) AS DATE)),
(@Bk1, 'S-199', CAST(DATEADD(day, 2, GETDATE()) AS DATE));

-- Ayesha Ahmed (ID 2) books Express-02 (ID 2), 1 seat. TotalFare: Distance(290) * 2.5 * 1 = 725
INSERT INTO Bookings (PassengerID, TrainID, BookingDate, SeatsBooked, TotalFare)
VALUES (2, 2, DATEADD(day, -3, GETDATE()), 1, 725.00);
DECLARE @Bk2 INT = SCOPE_IDENTITY();
INSERT INTO Payments (BookingID, Amount, PaymentDate, PaymentStatus)
VALUES (@Bk2, 725.00, DATEADD(day, -3, GETDATE()), 'Paid');
INSERT INTO Tickets (BookingID, SeatNumber, JourneyDate) VALUES
(@Bk2, 'S-150', CAST(DATEADD(day, 3, GETDATE()) AS DATE));

-- Muhammad Bilal (ID 3) books Zephyr-03 (ID 3), 4 seats. TotalFare: Distance(710) * 2.5 * 4 = 7100
INSERT INTO Bookings (PassengerID, TrainID, BookingDate, SeatsBooked, TotalFare)
VALUES (3, 3, DATEADD(day, -1, GETDATE()), 4, 7100.00);
DECLARE @Bk3 INT = SCOPE_IDENTITY();
INSERT INTO Payments (BookingID, Amount, PaymentDate, PaymentStatus)
VALUES (@Bk3, 7100.00, DATEADD(day, -1, GETDATE()), 'Paid');
INSERT INTO Tickets (BookingID, SeatNumber, JourneyDate) VALUES
(@Bk3, 'S-100', CAST(DATEADD(day, 1, GETDATE()) AS DATE)),
(@Bk3, 'S-99', CAST(DATEADD(day, 1, GETDATE()) AS DATE)),
(@Bk3, 'S-98', CAST(DATEADD(day, 1, GETDATE()) AS DATE)),
(@Bk3, 'S-97', CAST(DATEADD(day, 1, GETDATE()) AS DATE));
GO
