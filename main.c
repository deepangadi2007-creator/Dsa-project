#include "food.h"
#include "request.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Trims trailing newline characters from fgets input */
static void trimNewline(char *str) {
    size_t len = strlen(str);
    while (len > 0 && (str[len - 1] == '\n' || str[len - 1] == '\r')) {
        str[--len] = '\0';
    }
}

/* Reads a non-empty or optional line of text safely from stdin */
static void readLine(const char *prompt, char *buffer, size_t size, int allowEmpty) {
    while (1) {
        printf("%s", prompt);
        if (!fgets(buffer, (int)size, stdin)) {
            buffer[0] = '\0';
            return;
        }
        trimNewline(buffer);
        if (allowEmpty || buffer[0] != '\0') {
            return;
        }
        printf("  Input cannot be empty. Please try again.\n");
    }
}

/* Reads a validated integer within [minVal, maxVal] */
static int readIntInRange(const char *prompt, int minVal, int maxVal) {
    char line[64];
    char *endPtr = NULL;
    long val = 0;

    while (1) {
        readLine(prompt, line, sizeof(line), 0);
        val = strtol(line, &endPtr, 10);
        if (endPtr != line && *endPtr == '\0' && val >= minVal && val <= maxVal) {
            return (int)val;
        }
        printf("  Please enter a valid number between %d and %d.\n", minVal, maxVal);
    }
}

static void selectFoodCategory(char *outCategory, size_t size, int allowAny) {
    printf("  Select Category:\n");
    printf("    1. Vegetarian\n");
    printf("    2. Non-Vegetarian\n");
    printf("    3. Snacks\n");
    printf("    4. Fruits\n");
    if (allowAny) {
        printf("    5. Any / Mixed\n");
    }

    int choice = readIntInRange("  Choice: ", 1, allowAny ? 5 : 4);
    switch (choice) {
        case 1:
            strncpy(outCategory, "Vegetarian", size - 1);
            break;
        case 2:
            strncpy(outCategory, "Non-Vegetarian", size - 1);
            break;
        case 3:
            strncpy(outCategory, "Snacks", size - 1);
            break;
        case 4:
            strncpy(outCategory, "Fruits", size - 1);
            break;
        default:
            strncpy(outCategory, "Any", size - 1);
            break;
    }
    outCategory[size - 1] = '\0';
}

static void handleAddDonation(FoodList *foodList) {
    char donorName[FOOD_NAME_LEN];
    char foodName[FOOD_NAME_LEN];
    char category[FOOD_CAT_LEN];
    char unit[FOOD_UNIT_LEN];
    char location[FOOD_LOC_LEN];
    char contact[FOOD_PHONE_LEN];

    printf("\n--- Add Food Donation ---\n");
    readLine("  Donor Name: ", donorName, sizeof(donorName), 0);
    readLine("  Food Name: ", foodName, sizeof(foodName), 0);
    selectFoodCategory(category, sizeof(category), 0);
    int quantity = readIntInRange("  Quantity (e.g., 25): ", 1, 100000);
    readLine("  Unit (Servings/Packets/Kg/Boxes, Enter for Servings): ", unit, sizeof(unit), 1);
    readLine("  Pickup Location: ", location, sizeof(location), 0);
    readLine("  Contact Number: ", contact, sizeof(contact), 0);
    int expiryHours = readIntInRange("  Hours Until Expiry (1 - 720): ", 1, 720);

    FoodNode *added = addFoodDonation(
        foodList,
        donorName,
        foodName,
        category,
        quantity,
        unit[0] ? unit : "Servings",
        location,
        contact,
        expiryHours
    );

    if (added) {
        printf("  [OK] Added Donation #%d (%s, expires in %dh).\n",
               added->id,
               added->foodName,
               added->hoursUntilExpiry);
    } else {
        printf("  [ERROR] Could not add food donation.\n");
    }
}

static void handleDeleteDonation(FoodList *foodList) {
    if (countAvailableFood(foodList) == 0) {
        printf("\n[Delete Donation] No available food donations to delete.\n");
        return;
    }
    displayAvailableFood(foodList);
    int id = readIntInRange("Enter Donation ID to delete: ", 1, 1000000);
    if (deleteFoodDonationById(foodList, id)) {
        printf("  [OK] Donation #%d deleted.\n", id);
    } else {
        printf("  [NOT FOUND] No donation found with ID #%d.\n", id);
    }
}

static void handleAddRequest(RequestPriorityQueue *pq) {
    char requesterName[REQ_NAME_LEN];
    char orgName[REQ_NAME_LEN];
    char contact[REQ_PHONE_LEN];
    char foodItem[REQ_NAME_LEN];
    char category[REQ_CAT_LEN];
    char location[REQ_LOC_LEN];

    printf("\n--- Add Food Request ---\n");
    readLine("  Requester Name: ", requesterName, sizeof(requesterName), 0);
    readLine("  Organization Name (optional, press Enter to skip): ", orgName, sizeof(orgName), 1);
    readLine("  Contact Number: ", contact, sizeof(contact), 0);
    readLine("  Food Item Required (or 'Any'): ", foodItem, sizeof(foodItem), 0);
    selectFoodCategory(category, sizeof(category), 1);
    int quantity = readIntInRange("  Required Quantity: ", 1, 100000);
    int peopleCount = readIntInRange("  Number of People to Feed: ", 1, 100000);
    readLine("  Delivery/Pickup Location: ", location, sizeof(location), 0);
    int urgency = readIntInRange("  Urgency (1 = Normal, 2 = High, 3 = Critical): ", 1, 3);

    int reqId = addFoodRequest(
        pq,
        requesterName,
        orgName,
        contact,
        foodItem,
        category,
        quantity,
        peopleCount,
        location,
        urgency
    );

    if (reqId > 0) {
        printf("  [OK] Added Request #%d with %s priority.\n", reqId, urgencyToString(urgency));
    } else {
        printf("  [ERROR] Request queue is full or input was invalid.\n");
    }
}

static void handleManualCompleteRequest(RequestPriorityQueue *pq) {
    if (pq->size == 0) {
        printf("\n[Complete Request] No pending requests to complete.\n");
        return;
    }
    displayPendingRequests(pq);
    int reqId = readIntInRange("Enter Pending Request ID to mark completed: ", 1, 1000000);
    if (completeRequestById(pq, reqId)) {
        printf("  [OK] Request #%d marked as COMPLETED.\n", reqId);
    } else {
        printf("  [NOT FOUND] No pending request with ID #%d.\n", reqId);
    }
}

static void loadSampleData(FoodList *foodList, RequestPriorityQueue *pq) {
    addFoodDonation(foodList, "GreenBowl Kitchen", "Vegetable Pulao", "Vegetarian", 40, "Servings", "MG Road", "+91 9876543210", 3);
    addFoodDonation(foodList, "Harvest Bakery", "Whole Wheat Loaves", "Snacks", 25, "Packets", "Indiranagar", "+91 9876501234", 8);
    addFoodDonation(foodList, "Campus Mess", "Fresh Banana Boxes", "Fruits", 30, "Kg", "Jayanagar", "+91 9811122233", 14);
    addFoodDonation(foodList, "Spice Garden", "Chicken Biryani", "Non-Vegetarian", 20, "Servings", "Koramangala", "+91 9900112233", 2);

    addFoodRequest(pq, "Ananya", "Hope Shelter", "+91 9123456780", "Vegetable Pulao", "Vegetarian", 25, 25, "Shivajinagar", URGENCY_CRITICAL);
    addFoodRequest(pq, "Rahul", "City Night Home", "+91 9988776655", "Any", "Snacks", 15, 20, "Indiranagar", URGENCY_NORMAL);
    addFoodRequest(pq, "Meera", "Care Foundation", "+91 9001122334", "Chicken Biryani", "Non-Vegetarian", 20, 20, "BTM Layout", URGENCY_HIGH);

    printf("\n[OK] Loaded sample food donations and requests.\n");
}

static void printMenu(const FoodList *foodList, const RequestPriorityQueue *pq) {
    printf("\n========================================================\n");
    printf("   FOODLOOP - FOOD REDISTRIBUTION SYSTEM (C DSA CORE)\n");
    printf("   Available Donations: %d | Pending Requests: %d | Completed: %d\n",
           countAvailableFood(foodList),
           pq->size,
           pq->completedCount);
    printf("========================================================\n");
    printf("  1. Add Food Donation (Sorted Linked List)\n");
    printf("  2. Display Available Food (Soonest Expiry First)\n");
    printf("  3. Delete Food Donation\n");
    printf("  4. Add Food Request (Priority Queue / Max-Heap)\n");
    printf("  5. Display Pending Requests (Priority Order)\n");
    printf("  6. Process Highest-Priority Request\n");
    printf("  7. Run Food Matching Algorithm (Match All)\n");
    printf("  8. Mark Pending Request Completed by ID\n");
    printf("  9. Display Completed Requests\n");
    printf(" 10. Load Sample Data\n");
    printf("  0. Exit\n");
    printf("--------------------------------------------------------\n");
}

int main(void) {
    FoodList foodList;
    RequestPriorityQueue requestQueue;

    initFoodList(&foodList);
    initRequestQueue(&requestQueue);

    int running = 1;
    while (running) {
        printMenu(&foodList, &requestQueue);
        int choice = readIntInRange("Select an option (0-10): ", 0, 10);

        switch (choice) {
            case 1:
                handleAddDonation(&foodList);
                break;
            case 2:
                displayAvailableFood(&foodList);
                break;
            case 3:
                handleDeleteDonation(&foodList);
                break;
            case 4:
                handleAddRequest(&requestQueue);
                break;
            case 5:
                displayPendingRequests(&requestQueue);
                break;
            case 6:
                processTopRequest(&requestQueue, &foodList);
                break;
            case 7:
                matchDonationsWithRequests(&foodList, &requestQueue);
                break;
            case 8:
                handleManualCompleteRequest(&requestQueue);
                break;
            case 9:
                displayCompletedRequests(&requestQueue);
                break;
            case 10:
                loadSampleData(&foodList, &requestQueue);
                break;
            case 0:
                running = 0;
                break;
            default:
                break;
        }
    }

    freeFoodList(&foodList);
    printf("\nExiting FoodLoop C Backend. Memory freed successfully.\n");
    return 0;
}
