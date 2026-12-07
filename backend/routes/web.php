<?php

use Illuminate\Support\Facades\Route;

Route::inertia('/', 'welcome')->name('home');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::inertia('dashboard', 'dashboard')->name('dashboard');
});

Route::any('/storage/community_reports/{any?}', fn () => abort(404))->where('any', '.*');

require __DIR__.'/settings.php';
