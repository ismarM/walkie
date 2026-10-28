# Walkie – Project Brief

## 1. Vision

Walkie is a mobile hiking assistant that helps people plan and follow hiking routes in Slovenia.

The goal is to combine information that is normally spread across multiple applications into one simple interface.

## 2. Problem

Planning a hike often requires several services:

- A map or routing application
- A weather forecast
- Information about mountain huts and water sources
- Information about route distance and difficulty

Walkie combines relevant information in one hiking plan.

## 3. Target Users

Recreational hikers in Slovenia, including beginners and more experienced hikers.

The initial release is designed for Android and iOS smartphones.

## 4. Primary User Journey

1. Open Walkie.
2. Select a starting location.
3. Select a hiking destination.
4. Choose a hiking date.
5. Request a hiking plan.
6. View the calculated route on a map.
7. Review distance, duration, elevation data, weather, POIs, and warnings.
8. Decide whether to start the hike.

## 5. Core MVP

The first working version must support:

- Location selection
- Date selection
- Hiking route calculation
- Route visualization
- Route statistics
- Weather integration
- Points of interest
- Basic informational recommendations

## 6. Navigation Extension

After the core MVP works, implement a simple navigation mode.

The user can:

- Tap "Start Hike"
- Grant foreground location permission
- See their current GPS position
- Follow the planned route visually
- Recenter the map on their current position
- Tap "End Hike"

This is visual GPS assistance, not turn-by-turn navigation.

## 7. Export Extension

After navigation is working, implement:

- Export Map to PDF
- Save or share the PDF
- Export the route as GPX, if time permits

The PDF should contain a readable route map and essential route information.

## 8. Explicitly Excluded

- Authentication and user profiles
- Social networking
- Payments
- SOS functionality
- Voice-guided navigation
- Automatic rerouting
- Background GPS tracking
- Offline interactive map downloads
- AI chatbot
- Smartwatch support

## 9. Success Criteria

The core MVP succeeds when a user can choose two locations and a date, receive a real hiking route, and view available weather and POI information in one interface.

The navigation extension succeeds when a user can follow the route using foreground GPS tracking.

The export extension succeeds when a user can generate and save a readable PDF of the planned hike.

## 10. Project Boundaries

Walkie is intended for hiking planning and informational assistance.

It must not be presented as a certified emergency or safety navigation solution.
