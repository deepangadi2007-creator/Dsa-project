#include "request.h"

#include <stdio.h>
#include <string.h>

static void copyReqStringSafe(char *dest, size_t destSize, const char *src) {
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

/*
 * Priority comparator for the Max-Heap:
 * Returns 1 if request `a` has strictly higher priority than request `b`.
 * Higher urgency wins; on equal urgency, smaller ID (earlier request) wins.
 */
static int hasHigherPriority(const FoodRequest *a, const FoodRequest *b) {
    if (a->urgency != b->urgency) {
        return a->urgency > b->urgency;
    }
    return a->id < b->id;
}

static void swapRequests(FoodRequest *a, FoodRequest *b) {
    FoodRequest temp = *a;
    *a = *b;
    *b = temp;
}

/* Restores Max-Heap property upward after inserting at `index` */
static void heapifyUp(RequestPriorityQueue *pq, int index) {
    while (index > 0) {
        int parent = (index - 1) / 2;
        if (hasHigherPriority(&pq->heap[index], &pq->heap[parent])) {
            swapRequests(&pq->heap[index], &pq->heap[parent]);
            index = parent;
        } else {
            break;
        }
    }
}

/* Restores Max-Heap property downward starting from `index` */
static void heapifyDown(RequestPriorityQueue *pq, int index) {
    while (1) {
        int largest = index;
        int left = 2 * index + 1;
        int right = 2 * index + 2;

        if (left < pq->size && hasHigherPriority(&pq->heap[left], &pq->heap[largest])) {
            largest = left;
        }
        if (right < pq->size && hasHigherPriority(&pq->heap[right], &pq->heap[largest])) {
            largest = right;
        }
        if (largest != index) {
            swapRequests(&pq->heap[index], &pq->heap[largest]);
            index = largest;
        } else {
            break;
        }
    }
}

/* Re-inserts an existing FoodRequest struct back into the heap */
static int pushRequestStruct(RequestPriorityQueue *pq, const FoodRequest *req) {
    if (!pq || !req || pq->size >= MAX_REQUESTS) {
        return 0;
    }
    pq->heap[pq->size] = *req;
    heapifyUp(pq, pq->size);
    pq->size++;
    return 1;
}

/* Records a completed request into the completed history array */
static void archiveCompletedRequest(RequestPriorityQueue *pq, FoodRequest *req) {
    req->status = REQ_COMPLETED;
    if (pq->completedCount < MAX_REQUESTS) {
        pq->completed[pq->completedCount++] = *req;
    }
}

const char *urgencyToString(int urgency) {
    switch (urgency) {
        case URGENCY_CRITICAL:
            return "CRITICAL";
        case URGENCY_HIGH:
            return "HIGH";
        case URGENCY_NORMAL:
        default:
            return "NORMAL";
    }
}

void initRequestQueue(RequestPriorityQueue *pq) {
    if (!pq) {
        return;
    }
    pq->size = 0;
    pq->nextId = 1;
    pq->completedCount = 0;
}

int addFoodRequest(
    RequestPriorityQueue *pq,
    const char *requesterName,
    const char *organizationName,
    const char *contactNumber,
    const char *foodItem,
    const char *category,
    int requiredQuantity,
    int peopleCount,
    const char *location,
    int urgency
) {
    if (!pq || pq->size >= MAX_REQUESTS || requiredQuantity <= 0 || peopleCount <= 0) {
        return -1;
    }

    if (urgency < URGENCY_NORMAL) {
        urgency = URGENCY_NORMAL;
    } else if (urgency > URGENCY_CRITICAL) {
        urgency = URGENCY_CRITICAL;
    }

    FoodRequest req;
    memset(&req, 0, sizeof(req));
    req.id = pq->nextId++;
    copyReqStringSafe(req.requesterName, REQ_NAME_LEN, requesterName);
    copyReqStringSafe(req.organizationName, REQ_NAME_LEN, organizationName);
    copyReqStringSafe(req.contactNumber, REQ_PHONE_LEN, contactNumber);
    copyReqStringSafe(req.foodItem, REQ_NAME_LEN, (foodItem && *foodItem) ? foodItem : "Any");
    copyReqStringSafe(req.category, REQ_CAT_LEN, (category && *category) ? category : "Any");
    req.requiredQuantity = requiredQuantity;
    req.fulfilledQuantity = 0;
    req.peopleCount = peopleCount;
    copyReqStringSafe(req.location, REQ_LOC_LEN, location);
    req.urgency = urgency;
    req.status = REQ_PENDING;
    req.matchedDonationId = -1;

    if (!pushRequestStruct(pq, &req)) {
        return -1;
    }
    return req.id;
}

int popHighestPriorityRequest(RequestPriorityQueue *pq, FoodRequest *outRequest) {
    if (!pq || pq->size <= 0) {
        return 0;
    }

    if (outRequest) {
        *outRequest = pq->heap[0];
    }

    pq->heap[0] = pq->heap[pq->size - 1];
    pq->size--;
    if (pq->size > 0) {
        heapifyDown(pq, 0);
    }
    return 1;
}

void displayPendingRequests(const RequestPriorityQueue *pq) {
    if (!pq || pq->size == 0) {
        printf("\n[Pending Requests] No pending food requests in the priority queue.\n");
        return;
    }

    /* Copy the queue temporarily so popping shows exact priority order non-destructively */
    RequestPriorityQueue temp = *pq;
    printf("\n==================== PENDING FOOD REQUESTS (%d) ====================\n", pq->size);
    printf("(Ordered by Urgency [CRITICAL -> HIGH -> NORMAL], then FIFO)\n\n");

    FoodRequest req;
    while (popHighestPriorityRequest(&temp, &req)) {
        int remaining = req.requiredQuantity - req.fulfilledQuantity;
        const char *org = (req.organizationName[0] != '\0') ? req.organizationName : "Individual";
        printf("ID: %-4d | [%-8s] | Item: %-18s | Cat: %-14s\n",
               req.id,
               urgencyToString(req.urgency),
               req.foodItem,
               req.category);
        printf("         Requester: %-16s (%s) | People: %d | Need: %d (Fulfilled: %d/%d)\n",
               req.requesterName,
               org,
               req.peopleCount,
               remaining,
               req.fulfilledQuantity,
               req.requiredQuantity);
        printf("         Location: %-24s | Contact: %s\n",
               req.location,
               req.contactNumber);
        printf("--------------------------------------------------------------------\n");
    }
}

void displayCompletedRequests(const RequestPriorityQueue *pq) {
    if (!pq || pq->completedCount == 0) {
        printf("\n[Completed Requests] No requests have been completed yet.\n");
        return;
    }

    printf("\n==================== COMPLETED FOOD REQUESTS (%d) ====================\n\n", pq->completedCount);
    for (int i = 0; i < pq->completedCount; i++) {
        const FoodRequest *req = &pq->completed[i];
        printf("ID: %-4d | Item: %-18s | Cat: %-14s | Fulfilled: %d/%d\n",
               req->id,
               req->foodItem,
               req->category,
               req->fulfilledQuantity,
               req->requiredQuantity);
        printf("         Requester: %-18s | Location: %-20s | Matched Donation ID: %d\n",
               req->requesterName,
               req->location,
               req->matchedDonationId);
        printf("----------------------------------------------------------------------\n");
    }
}

/*
 * Checks whether a food donation node satisfies a request's category.
 * If `requireNameMatch` is non-zero, also checks that the donation name
 * matches the requested `foodItem` (or that `foodItem` is "Any").
 */
static int isDonationSuitable(const FoodNode *food, const FoodRequest *req, int requireNameMatch) {
    if (!food || !req || food->quantity <= 0) {
        return 0;
    }

    int categoryMatches = strEqualsIgnoreCase(req->category, "Any") ||
                          strEqualsIgnoreCase(food->category, req->category);
    if (!categoryMatches) {
        return 0;
    }

    if (!requireNameMatch || strEqualsIgnoreCase(req->foodItem, "Any") || req->foodItem[0] == '\0') {
        return 1;
    }

    return strContainsIgnoreCase(food->foodName, req->foodItem) ||
           strContainsIgnoreCase(req->foodItem, food->foodName);
}

/*
 * Finds the best matching food donation in the expiry-sorted linked list.
 * Since `foodList` is sorted by `hoursUntilExpiry` ascending, the first
 * suitable node encountered is guaranteed to be the closest to expiry.
 *
 * Pass 1 prefers matching both category and food item name.
 * Pass 2 falls back to matching category if no exact item name match exists.
 */
static FoodNode *findBestMatchingDonation(const FoodList *foodList, const FoodRequest *req) {
    if (!foodList || !req) {
        return NULL;
    }

    for (FoodNode *curr = foodList->head; curr != NULL; curr = curr->next) {
        if (isDonationSuitable(curr, req, 1)) {
            return curr;
        }
    }

    for (FoodNode *curr = foodList->head; curr != NULL; curr = curr->next) {
        if (isDonationSuitable(curr, req, 0)) {
            return curr;
        }
    }

    return NULL;
}

/*
 * Attempts to fulfill a single request from `foodList` using soonest-expiring
 * suitable donations. Returns 1 if fully satisfied, 0 if still pending.
 */
static int fulfillSingleRequest(FoodList *foodList, FoodRequest *req) {
    while (req->fulfilledQuantity < req->requiredQuantity) {
        FoodNode *match = findBestMatchingDonation(foodList, req);
        if (!match) {
            break;
        }

        int needed = req->requiredQuantity - req->fulfilledQuantity;
        int allocated = (match->quantity < needed) ? match->quantity : needed;

        match->quantity -= allocated;
        req->fulfilledQuantity += allocated;
        req->matchedDonationId = match->id;

        printf("  -> Matched Request #%d (%s, %s) with Donation #%d (%s, expires in %dh): allocated %d %s.\n",
               req->id,
               req->requesterName,
               urgencyToString(req->urgency),
               match->id,
               match->foodName,
               match->hoursUntilExpiry,
               allocated,
               match->unit);

        if (match->quantity <= 0) {
            int depletedId = match->id;
            deleteFoodDonationById(foodList, depletedId);
            printf("     Donation #%d is now fully allocated and removed from available stock.\n", depletedId);
        }
    }

    return req->fulfilledQuantity >= req->requiredQuantity;
}

int processTopRequest(RequestPriorityQueue *pq, FoodList *foodList) {
    if (!pq || !foodList) {
        return 0;
    }

    FoodRequest topReq;
    if (!popHighestPriorityRequest(pq, &topReq)) {
        printf("\n[Process Request] No pending requests to process.\n");
        return 0;
    }

    printf("\nProcessing highest-priority Request #%d [%s] (%s)...\n",
           topReq.id,
           urgencyToString(topReq.urgency),
           topReq.foodItem);

    if (fulfillSingleRequest(foodList, &topReq)) {
        archiveCompletedRequest(pq, &topReq);
        printf("  [DONE] Request #%d fully fulfilled and marked COMPLETED.\n", topReq.id);
        return 1;
    }

    /* No (or insufficient) matching food right now: keep remainder in priority queue */
    pushRequestStruct(pq, &topReq);
    printf("  [PENDING] Insufficient matching food for Request #%d (%d/%d fulfilled). Kept in queue.\n",
           topReq.id,
           topReq.fulfilledQuantity,
           topReq.requiredQuantity);
    return 0;
}

int completeRequestById(RequestPriorityQueue *pq, int requestId) {
    if (!pq || pq->size == 0) {
        return 0;
    }

    int targetIdx = -1;
    for (int i = 0; i < pq->size; i++) {
        if (pq->heap[i].id == requestId) {
            targetIdx = i;
            break;
        }
    }

    if (targetIdx == -1) {
        return 0;
    }

    FoodRequest completedReq = pq->heap[targetIdx];
    completedReq.fulfilledQuantity = completedReq.requiredQuantity;
    archiveCompletedRequest(pq, &completedReq);

    /* Replace removed element with the last element and restore heap property */
    pq->heap[targetIdx] = pq->heap[pq->size - 1];
    pq->size--;
    if (targetIdx < pq->size) {
        heapifyUp(pq, targetIdx);
        heapifyDown(pq, targetIdx);
    }

    return 1;
}

int matchDonationsWithRequests(FoodList *foodList, RequestPriorityQueue *pq) {
    if (!foodList || !pq) {
        return 0;
    }

    if (pq->size == 0) {
        printf("\n[Matching] No pending food requests to match.\n");
        return 0;
    }
    if (foodList->head == NULL) {
        printf("\n[Matching] No available food donations to match.\n");
        return 0;
    }

    printf("\n==================== RUNNING FOOD MATCHING ALGORITHM ====================\n");

    RequestPriorityQueue unfulfilled;
    initRequestQueue(&unfulfilled);
    unfulfilled.nextId = pq->nextId;

    int completedInRun = 0;
    FoodRequest currentReq;

    /* Pop requests strictly in priority order and match against soonest-expiring food */
    while (popHighestPriorityRequest(pq, &currentReq)) {
        if (fulfillSingleRequest(foodList, &currentReq)) {
            archiveCompletedRequest(pq, &currentReq);
            completedInRun++;
            printf("  [COMPLETED] Request #%d fulfilled.\n", currentReq.id);
        } else {
            pushRequestStruct(&unfulfilled, &currentReq);
            printf("  [WAITING] Request #%d remains pending (%d/%d fulfilled).\n",
                   currentReq.id,
                   currentReq.fulfilledQuantity,
                   currentReq.requiredQuantity);
        }
    }

    /* Restore unfulfilled requests back into the main priority queue */
    while (popHighestPriorityRequest(&unfulfilled, &currentReq)) {
        pushRequestStruct(pq, &currentReq);
    }

    printf("=========================================================================\n");
    printf("Matching summary: %d request(s) completed, %d request(s) still pending.\n",
           completedInRun,
           pq->size);

    return completedInRun;
}
