#include "food.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Safely copies a string into a fixed-size buffer with null termination */
static void copyStringSafe(char *dest, size_t destSize, const char *src) {
    if (destSize == 0) {
        return;
    }
    if (!src) {
        dest[0] = '\0';
        return;
    }
    strncpy(dest, src, destSize - 1);
    dest[destSize - 1] = '\0';
}

int strEqualsIgnoreCase(const char *a, const char *b) {
    if (!a || !b) {
        return 0;
    }
    while (*a && *b) {
        if (tolower((unsigned char)*a) != tolower((unsigned char)*b)) {
            return 0;
        }
        a++;
        b++;
    }
    return *a == *b;
}

int strContainsIgnoreCase(const char *haystack, const char *needle) {
    if (!haystack || !needle) {
        return 0;
    }
    if (*needle == '\0') {
        return 1;
    }

    for (const char *h = haystack; *h != '\0'; h++) {
        const char *p = h;
        const char *q = needle;
        while (*p && *q && tolower((unsigned char)*p) == tolower((unsigned char)*q)) {
            p++;
            q++;
        }
        if (*q == '\0') {
            return 1;
        }
    }
    return 0;
}

void initFoodList(FoodList *list) {
    if (!list) {
        return;
    }
    list->head = NULL;
    list->count = 0;
    list->nextId = 1;
}

void freeFoodList(FoodList *list) {
    if (!list) {
        return;
    }
    FoodNode *current = list->head;
    while (current != NULL) {
        FoodNode *nextNode = current->next;
        free(current);
        current = nextNode;
    }
    list->head = NULL;
    list->count = 0;
}

FoodNode *addFoodDonation(
    FoodList *list,
    const char *donorName,
    const char *foodName,
    const char *category,
    int quantity,
    const char *unit,
    const char *location,
    const char *contactNumber,
    int hoursUntilExpiry
) {
    if (!list || quantity <= 0 || hoursUntilExpiry <= 0) {
        return NULL;
    }

    FoodNode *newNode = (FoodNode *)malloc(sizeof(FoodNode));
    if (!newNode) {
        fprintf(stderr, "Error: Memory allocation failed for new food donation.\n");
        return NULL;
    }

    newNode->id = list->nextId++;
    copyStringSafe(newNode->donorName, FOOD_NAME_LEN, donorName);
    copyStringSafe(newNode->foodName, FOOD_NAME_LEN, foodName);
    copyStringSafe(newNode->category, FOOD_CAT_LEN, category);
    newNode->quantity = quantity;
    copyStringSafe(newNode->unit, FOOD_UNIT_LEN, (unit && *unit) ? unit : "Servings");
    copyStringSafe(newNode->location, FOOD_LOC_LEN, location);
    copyStringSafe(newNode->contactNumber, FOOD_PHONE_LEN, contactNumber);
    newNode->hoursUntilExpiry = hoursUntilExpiry;
    newNode->next = NULL;

    /*
     * Sorted insertion by `hoursUntilExpiry` ascending:
     * Items closer to expiry are placed closer to the head so they are
     * matched and redistributed before fresher items.
     */
    if (list->head == NULL || hoursUntilExpiry < list->head->hoursUntilExpiry) {
        newNode->next = list->head;
        list->head = newNode;
    } else {
        FoodNode *curr = list->head;
        while (curr->next != NULL && curr->next->hoursUntilExpiry <= hoursUntilExpiry) {
            curr = curr->next;
        }
        newNode->next = curr->next;
        curr->next = newNode;
    }

    list->count++;
    return newNode;
}

void displayAvailableFood(const FoodList *list) {
    if (!list || list->head == NULL) {
        printf("\n[Available Food] No food donations are currently available.\n");
        return;
    }

    printf("\n==================== AVAILABLE FOOD DONATIONS (%d) ====================\n", list->count);
    printf("(Ordered by soonest expiry time)\n\n");

    const FoodNode *curr = list->head;
    while (curr != NULL) {
        const char *urgencyTag = (curr->hoursUntilExpiry <= 6) ? "URGENT" : "FRESH";
        printf("ID: %-4d | %-22s | %-14s | Qty: %d %-8s | Expires in: %dh [%s]\n",
               curr->id,
               curr->foodName,
               curr->category,
               curr->quantity,
               curr->unit,
               curr->hoursUntilExpiry,
               urgencyTag);
        printf("         Donor: %-20s | Location: %-22s | Contact: %s\n",
               curr->donorName,
               curr->location,
               curr->contactNumber);
        printf("------------------------------------------------------------------------\n");
        curr = curr->next;
    }
}

int deleteFoodDonationById(FoodList *list, int id) {
    if (!list || list->head == NULL) {
        return 0;
    }

    FoodNode *curr = list->head;
    FoodNode *prev = NULL;

    while (curr != NULL && curr->id != id) {
        prev = curr;
        curr = curr->next;
    }

    if (curr == NULL) {
        return 0;
    }

    if (prev == NULL) {
        list->head = curr->next;
    } else {
        prev->next = curr->next;
    }

    free(curr);
    list->count--;
    return 1;
}

FoodNode *findFoodById(const FoodList *list, int id) {
    if (!list) {
        return NULL;
    }

    FoodNode *curr = list->head;
    while (curr != NULL) {
        if (curr->id == id) {
            return curr;
        }
        curr = curr->next;
    }
    return NULL;
}

int countAvailableFood(const FoodList *list) {
    return list ? list->count : 0;
}
