<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    // GET /api/admin/dashboard
    public function index(Request $request): JsonResponse
    {
        $startDate = now()->subDays(6)->startOfDay();
        $previousWeekStart = now()->subDays(13)->startOfDay();

        $totalVariants = ProductVariant::whereHas('product')->count();
        $inStockVariants = ProductVariant::whereHas('product')
            ->where('stock', '>', 0)
            ->count();
        $inStockVariantsPercentage = $totalVariants > 0
            ? round(($inStockVariants / $totalVariants) * 100, 1)
            : 0.0;

        $currentWeekOrdersCount = Order::query()
            ->where('created_at', '>=', $startDate)
            ->count();
        $previousWeekOrdersCount = Order::query()
            ->where('created_at', '>=', $previousWeekStart)
            ->where('created_at', '<', $startDate)
            ->count();

        if ($previousWeekOrdersCount > 0) {
            $ordersChangeVsLastWeekPercentage = round(
                (($currentWeekOrdersCount - $previousWeekOrdersCount) / $previousWeekOrdersCount) * 100,
                1
            );
        } else {
            $ordersChangeVsLastWeekPercentage = $currentWeekOrdersCount > 0 ? 100.0 : 0.0;
        }

        $summary = [
            'total_products' => Product::count(),
            'available_products' => Product::available()->count(),
            'total_orders' => Order::count(),
            'pending_orders' => Order::where('status', 'pending')->count(),
            'total_revenue' => (int) Order::where('payment_status', 'paid')->sum('grand_total'),
            'new_products_this_month' => Product::where('created_at', '>=', now()->startOfMonth())->count(),
            'in_stock_variants_percentage' => $inStockVariantsPercentage,
            'orders_change_vs_last_week_percentage' => $ordersChangeVsLastWeekPercentage,
        ];

        $recentOrders = Order::with(['payment:id,order_id,payment_method,transaction_status,paid_at'])
            ->withCount('items')
            ->latest()
            ->limit(5)
            ->get();

        $lowStockVariants = ProductVariant::with(['product:id,name,slug'])
            ->whereHas('product')
            ->where('stock', '>', 0)
            ->whereColumn('stock', '<=', 'low_stock_threshold')
            ->orderBy('stock')
            ->orderBy('id')
            ->limit(10)
            ->get();

        $lowStockVariants->each(function (ProductVariant $variant): void {
            $variant->setAttribute('stock_status', $variant->stock_status);
        });

        $outOfStockVariants = ProductVariant::with(['product:id,name,slug'])
            ->whereHas('product')
            ->where('stock', '<=', 0)
            ->orderBy('id')
            ->limit(10)
            ->get();

        $outOfStockVariants->each(function (ProductVariant $variant): void {
            $variant->setAttribute('stock_status', $variant->stock_status);
        });

        $recent7DaysOrders = Order::query()
            ->where('created_at', '>=', $startDate)
            ->get(['created_at', 'payment_status', 'grand_total']);

        $groupedByDate = $recent7DaysOrders->groupBy(fn (Order $order) => $order->created_at->format('Y-m-d'));

        $ordersLast7Days = [];
        for ($i = 6; $i >= 0; $i--) {
            $dateKey = now()->subDays($i)->format('Y-m-d');
            $dayOrders = $groupedByDate->get($dateKey, collect());

            $ordersLast7Days[] = [
                'date' => $dateKey,
                'orders_count' => $dayOrders->count(),
                'revenue' => (int) $dayOrders
                    ->where('payment_status', 'paid')
                    ->sum('grand_total'),
            ];
        }

        return $this->apiResponse([
            'summary' => $summary,
            'recent_orders' => $recentOrders,
            'low_stock_variants' => $lowStockVariants,
            'out_of_stock_variants' => $outOfStockVariants,
            'orders_last_7_days' => $ordersLast7Days,
        ], 'Data dashboard admin berhasil diambil');
    }
}
